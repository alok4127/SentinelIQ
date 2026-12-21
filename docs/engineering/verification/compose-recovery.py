"""Run only on an approved Docker Linux engine. Uses a fresh project and named volumes."""
import argparse
import json
import os
import secrets
import subprocess
import tempfile
import time
import uuid
import webbrowser
from itertools import takewhile
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[3]
OVERLAY = """services:
  postgres: {ports: !reset []}
  redis: {ports: !reset []}
  kafka: {ports: !reset []}
  backend: {ports: !reset []}
  frontend:
    ports: !override
      - "127.0.0.1::8080"
"""


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def runtime_notice(lines):
    """Return the first committed backend probe announced by a complete SSE frame."""
    event = ""
    event_id = ""
    data = []
    for raw in lines:
        line = raw.decode("utf-8").rstrip("\r\n")
        if line:
            field, _, value = line.partition(":")
            if field == "event":
                event = value.strip()
            elif field == "id":
                event_id = value.strip()
            elif field == "data":
                data.append(value.lstrip())
            continue
        if event == "EVENT_NORMALIZED" and data:
            message = json.loads("\n".join(data))
            payload = message["payload"]
            if (message["type"] == event and payload.get("service") == "sentineliq-backend"
                    and payload.get("source") == "runtime-probe" and payload.get("eventType") == "runtime_sample"):
                require(message["eventId"] == event_id, "SSE event identity mismatch")
                return str(uuid.UUID(message["eventId"]))
        event = ""
        event_id = ""
        data.clear()
    raise RuntimeError("No backend probe received over SSE")


def open_dashboard(url):
    if os.name == "nt":
        for key in ("ProgramFiles", "LOCALAPPDATA", "ProgramFiles(x86)"):
            folder = os.environ.get(key)
            if not folder:
                continue
            brave = Path(folder) / "BraveSoftware/Brave-Browser/Application/brave.exe"
            if brave.is_file():
                try:
                    subprocess.Popen([str(brave), "--new-tab", url])
                    return
                except OSError:
                    print("Brave could not start. Copy the dashboard URL into Brave.")
                    return
    webbrowser.open_new_tab(url)


def run(config_only, demo=False, screenshots=False):
    if not config_only:
        subprocess.run(["docker", "version", "--format", "{{.Server.Version}}"], check=True, timeout=20)
    project = "siqgate" + uuid.uuid4().hex
    evidence = Path(tempfile.mkdtemp(prefix=project + "-"))
    print("Evidence:", evidence, flush=True)
    overlay = evidence / "ports.yml"
    overlay.write_text(OVERLAY, encoding="utf-8")
    env = {**os.environ, "POSTGRES_PASSWORD": secrets.token_urlsafe(32)}
    command = ["docker", "compose", "-p", project, "-f", str(ROOT / "docker-compose.yml"), "-f", str(overlay)]
    transcript = evidence / "checks.jsonl"

    def record(check, result):
        with transcript.open("a", encoding="utf-8") as f:
            f.write(json.dumps({"check": check, "result": result}, default=str) + "\n")

    def compose(*args, timeout=120):
        result = subprocess.run(command + list(args), cwd=ROOT, env=env, capture_output=True,
                                text=True, encoding="utf-8", errors="replace", timeout=timeout)
        record("compose " + " ".join(args), {"exit": result.returncode})
        if args[0] == "up":
            (evidence / "startup.log").write_text(
                (result.stdout + result.stderr).replace(env["POSTGRES_PASSWORD"], "[redacted]"), encoding="utf-8")
        if result.returncode:
            if args[0] == "up":
                # BuildKit writes diagnostics to either stream, depending on the Compose version.
                errors = [line for line in (result.stdout + result.stderr).splitlines()
                          if any(marker in line for marker in ("[ERROR]", "FAIL ", "Error:", "error TS", "npm error"))]
                for line in errors[:12]:
                    print(line.replace(env["POSTGRES_PASSWORD"], "[redacted]"), flush=True)
                print("Full build output:", evidence / "startup.log", flush=True)
            raise RuntimeError(result.stderr[-2000:].replace(env["POSTGRES_PASSWORD"], "[redacted]"))
        return result.stdout.strip()

    config = json.loads(compose("config", "--format", "json"))
    require(config["name"] == project, "Unexpected project")
    existing = [] if config_only else subprocess.check_output(
        ["docker", "volume", "ls", "--format", "{{.Name}}"], text=True).splitlines()
    for vol in config["volumes"].values():
        require(not vol.get("external") and vol["name"].startswith(project + "_") and vol["name"] not in existing,
                "Refusing a pre-existing or external volume")
    for name, service in config["services"].items():
        require("container_name" not in service, "Refusing fixed container names")
        require(all(v["type"] == "volume" and v["source"] in config["volumes"] for v in service.get("volumes", [])),
                "Expected project-owned volumes only")
        if name != "frontend":
            require(not service.get("ports"), "Unexpected published infrastructure port")
    ports = config["services"]["frontend"]["ports"]
    require(len(ports) == 1 and ports[0]["host_ip"] == "127.0.0.1" and ports[0]["target"] == 8080,
            "Expected one loopback console")
    record("project", project)
    if config_only:
        record("configuration", "VALID")
        print("Configuration valid. No containers started.")
        return

    def sql(statement):
        value = compose("exec", "-T", "postgres", "psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "sentineliq",
                        "-d", "sentineliq", "-c", statement)
        record("SQL " + statement, value)
        return value

    try:
        print("Building and starting the isolated stack. The first build can take several minutes.", flush=True)
        compose("up", "--build", "-d", "--wait", "--wait-timeout", "240", timeout=1800)
        port = compose("port", "frontend", "8080")
        require(port.startswith("127.0.0.1:"), "Unexpected host binding")
        origin = "http://" + port
        deadline = time.monotonic() + 30
        while True:
            try:
                with urlopen(origin + "/dashboard", timeout=5) as page:
                    require(b"SentinelIQ" in page.read(), "Unexpected frontend page")
                break
            except OSError:
                if time.monotonic() >= deadline:
                    raise
                time.sleep(1)

        def api(path, body=None):
            request = Request(origin + path, data=None if body is None else json.dumps(body).encode(),
                              headers={"Content-Type": "application/json", "X-SentinelIQ-Request": "1"})
            before = time.monotonic()
            try:
                response = urlopen(request, timeout=15)
            except HTTPError as error:
                with error:
                    body = error.read().decode("utf-8", errors="replace")
                    record(path, {"status": error.code, "body": body.replace(env["POSTGRES_PASSWORD"], "[redacted]")})
                print(f"{path} returned HTTP {error.code}. See {transcript} for the response.", flush=True)
                raise
            with response:
                require(response.geturl() == request.full_url, "Unexpected redirect")
                result = json.load(response)
                record(path, {"status": response.status, "elapsed_ms": round(1000 * (time.monotonic() - before), 2),
                              "body": result})
                return result

        versions = sql("select string_agg(version, ',' order by installed_rank) from flyway_schema_history where success and version is not null")
        require(versions == "1,2,3,4", "Flyway version mismatch")
        require(api("/api/system/health")["metrics"]["databaseWriteReady"] is True, "Database failed write readiness")
        sample_ids = set()
        deadline = time.monotonic() + 90
        while len(sample_ids) < 2:
            page = api("/api/events?service=sentineliq-backend&eventType=runtime_sample&size=1")
            for sample in page["content"]:
                require(sample["source"] == "runtime-probe" and sample["service"] == "sentineliq-backend"
                        and sample["eventType"] == "runtime_sample", "Unexpected runtime sample source")
                attrs = sample["attributes"]
                require(attrs["latencyMs"] >= 0 and attrs["heapUsedMiB"] >= 0, "Missing runtime measurements")
                sample_ids.add(str(uuid.UUID(sample["eventId"])))
            if len(sample_ids) < 2:
                require(time.monotonic() < deadline, "Dashboard API did not advance to a second runtime sample")
                time.sleep(2)
        for sample_id in sorted(sample_ids):
            require(sql(f"select count(*) from events where normalized and event_id='{sample_id}'") == "1",
                    "Runtime sample does not have exactly one normalized row")
        record("live runtime samples", sorted(sample_ids))
        if screenshots:
            subprocess.run(["node","e2e/live.mjs",origin],cwd=ROOT / "frontend",check=True,timeout=150)
            record("Live browser checks", "PASS")
        if demo:
            require("READ" in api("/api/access")["permissions"], "Missing dashboard access")
            api("/api/incidents?size=4")
            search_id = min(sample_ids)
            matches = api("/api/events?search=" + search_id)
            require(any(row["eventId"] == search_id for row in matches["content"]), "Event search mismatch")
            request = Request(origin + "/api/stream", headers={"Accept": "text/event-stream"})
            with urlopen(request, timeout=20) as stream:
                require(stream.headers.get_content_type() == "text/event-stream", "Expected an SSE stream")
                deadline = time.monotonic() + 45
                notice = runtime_notice(takewhile(lambda _: time.monotonic() < deadline, stream))
            require(sql(f"select count(*) from events where normalized and event_id='{notice}'") == "1",
                    "Normalized SSE arrived without its committed event")
            record("SSE normalized runtime event", notice)
            require(api("/api/events/" + notice)["eventId"] == notice, "Event API identity mismatch")
            try:
                for window, bucket_count in (("15m", 15), ("1h", 12), ("6h", 12), ("24h", 12)):
                    stats = api("/api/analytics/overview?window=" + window)
                    volume = stats["timeSeriesVolume"]
                    require(len(volume) == bucket_count and all(row.get("bucketStart", "").endswith("Z") for row in volume),
                            f"Invalid chart buckets for {window}")
                    require(sum(row["events"] for row in volume) >= 2 and stats["latencySamples"] >= 2,
                            f"Missing live chart data for {window}")
            except (HTTPError, RuntimeError) as error:
                if isinstance(error, HTTPError) and error.code < 500:
                    raise
                url = origin + "/events"
                record("analytics failed, events only", url)
                print("Analytics check FAILED. Opening the verified live events feed:", url, flush=True)
                open_dashboard(url)
                input("Press Enter to stop the demo and report the failure. ")
                raise
            url = origin + "/dashboard"
            record("demo ready", url)
            print("Verified live readings, SSE, PostgreSQL and analytics. Open", url, flush=True)
            open_dashboard(url)
            input("Keep this window open during the demo. Press Enter to stop this stack. ")
            return
        def wait_for(check, message, timeout=100):
            deadline = time.monotonic() + timeout
            while not check():
                require(time.monotonic() < deadline, message)
                time.sleep(2)

        def health(name):
            return json.loads(compose("exec","-T","backend","wget","-q","-O","-",
                                      "http://127.0.0.1:8080/actuator/health/" + name))["status"]

        require(health("readiness") == "UP", "Initial write probe failed")
        require(api("/api/system/health")["redis"]["status"] == "UP", "Redis unavailable at startup")
        compose("stop","redis")
        require(api("/api/system/health")["redis"]["status"] != "UP", "Missing Redis outage")
        require(health("readiness") == "UP", "Optional Redis blocked ingestion")
        compose("start","redis")
        wait_for(lambda: api("/api/system/health")["redis"]["status"] == "UP", "Redis failed to recover")
        compose("stop","postgres")
        require(health("liveness") == "UP", "DB outage broke liveness")
        require(compose("exec","-T","backend","sh","-c",
                "wget -S -O /dev/null http://127.0.0.1:8080/actuator/health/readiness 2>&1 | grep '503'"),
                "DB outage did not return 503")
        compose("start","postgres")
        wait_for(lambda: api("/api/system/health")["metrics"]["databaseWriteReady"], "DB failed to recover")
        require(health("readiness") == "UP", "Readiness did not recover")
        restore = "sentineliq_restore_" + uuid.uuid4().hex
        compose("exec","-T","postgres","createdb","-U","sentineliq",restore)
        script = (ROOT / "infra/backup/postgres-backup.sh").read_text(encoding="utf-8")
        check = """
set -eu
export PGHOST=/var/run/postgresql PGUSER=sentineliq PGDATABASE=sentineliq PGPASS_SOURCE=/dev/null
BACKUP_DIR=$(mktemp -d)
export BACKUP_DIR
cat > "$BACKUP_DIR/backup.sh" <<'SCRIPT'
""" + script + """
SCRIPT
sh "$BACKUP_DIR/backup.sh" once
sh "$BACKUP_DIR/backup.sh" health
export PGDATABASE="$1"
sh "$BACKUP_DIR/backup.sh" restore-check "$BACKUP_DIR"/*.dump
if sh "$BACKUP_DIR/backup.sh" restore-check "$BACKUP_DIR"/*.dump; then exit 1; else test "$?" = 2; fi
"""
        subprocess.run(command + ["exec","-T","--user","postgres","postgres","sh","-s","--",restore],
                       input=check.encode(), cwd=ROOT, env=env, check=True, timeout=120)
        for sample_id in sample_ids:
            query = f"select count(*) from events where normalized and event_id='{sample_id}'"
            require(sql(query) == "1", "Record lost on restart")
            require(compose("exec","-T","postgres","psql","-XAt","-U","sentineliq","-d",restore,"-c",query)
                    == "1", "Restored sample mismatch")
        record("PostgreSQL restart and backup restore", "PASS")
        compose("stop", "kafka")
        require(api("/api/system/health")["kafka"]["status"] == "DOWN", "Metadata probe did not detect broker outage")
        event_id = uuid.uuid4().hex
        event = {"eventId": event_id, "service": "gate-" + event_id, "source": "verification", "schemaVersion": "1.0",
                 "environment": "test", "occurredAt": datetime.now(timezone.utc).isoformat(), "eventType": "http_request",
                 "severity": "INFO", "message": "disposable broker recovery check"}
        result = api("/api/ingest/events", {"events": [event, {"service": "missing-fields"}]})
        require((result["accepted"], result["rejected"], result["duplicates"]) == (1, 1, 0), "Wrong batch result")
        require(sql(f"select count(*) from processing_records where event_id='{event_id}' and stage='INGESTED' and status='SUCCESS'") == "1",
                "Missing committed receipt")
        raw = json.loads(sql(f"select payload from event_outbox where kind='RAW' and event_id='{event_id}'"))
        require(all(raw.get(k) == v for k, v in event.items() if k != "occurredAt") and
                datetime.fromisoformat(raw["occurredAt"].replace("Z", "+00:00")) == datetime.fromisoformat(event["occurredAt"]),
                "Pending payload mismatch")
        count = f"select count(*) from events where event_id='{event_id}'"
        require(sql(count) == "0", "Record normalized during broker outage")
        wait_for(lambda: int(sql(f"select attempts from event_outbox where kind='RAW' and event_id='{event_id}'")) > 0,
                 "Failed broker delivery was not retained", 180)
        require(health("liveness") == "UP" and health("readiness") == "UP", "Durable queue is unavailable")
        compose("stop", "backend")
        compose("start", "kafka")
        compose("up", "-d", "--wait", "--wait-timeout", "180", "backend", timeout=240)
        deadline = time.monotonic() + 120
        while sql(count) != "1":
            require(time.monotonic() < deadline, "Pending event did not normalize after restoration")
            time.sleep(2)
        require(api("/api/events/" + event_id)["message"] == event["message"], "Read API payload mismatch")
        duplicate = api("/api/ingest/events", {"events": [event]})
        require((duplicate["accepted"], duplicate["duplicates"], duplicate["rejected"]) == (0, 1, 0), "Wrong replay result")
        require(sql(count) == "1", "Duplicate persisted")
        require(sql(f"select count(*) from processing_records where event_id='{event_id}' and stage='NORMALIZED' and status='SUCCESS'") == "1",
                "Wrong normalized stage count")
        stats = api("/api/analytics/overview?window=15m")
        require(any(row["service"] == event["service"] and row["samples"] == 1 for row in stats["investigation"]["reliability"]),
                "Analytics omitted the normalized event")
        health = api("/api/system/health")
        require(health["kafka"]["status"] == "UP", "Broker metadata did not recover")
        require(health["consumers"]["status"] == "UP", "Consumer group has no confirmed partition assignment")
    finally:
        # This fresh project owns all containers. Preserve named volumes for inspection.
        try:
            (evidence / "services.log").write_text(compose("logs", "--no-color", "--tail", "150").replace(env["POSTGRES_PASSWORD"], "[redacted]"), encoding="utf-8")
        finally:
            compose("down", "--timeout", "90", timeout=180)
    record("result", "PASS")
    print("PASS", evidence)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check-config", action="store_true", help="Render and validate project isolation without the engine")
    mode.add_argument("--run", action="store_true", help="Build and start the disposable stack, stop its broker and verify recovery")
    mode.add_argument("--demo", action="store_true", help="Verify live data and open the dashboard until Enter is pressed")
    parser.add_argument("--screenshots",action="store_true")
    args = parser.parse_args()
    run(args.check_config, args.demo, args.screenshots)
