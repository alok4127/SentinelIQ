"""Run on Windows with Python 3 and JDK 17 after packaging the backend."""
import hashlib
import http.client
import json
import os
from pathlib import Path
import socket
import subprocess
import time
from datetime import datetime, timezone
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[3]
JAR = ROOT / "backend/target/sentineliq-backend-1.0.0.jar"
H2 = Path.home() / ".m2/repository/com/h2database/h2/2.3.232/h2-2.3.232.jar"
RUN = Path(os.environ["TEMP"]) / ("sentinel-recovery-" + uuid4().hex)
RUN.mkdir()  # Inherit access rights from the Windows test user's writable temp directory.
DB = RUN / "data/sentineliq.mv.db"
ID = "crash-" + uuid4().hex
MESSAGE = "forced termination recovery " + ID
BASE = "127.0.0.1"
PORT = None
OWNER = uuid4().hex

def request(method, path, body=None):
    conn = http.client.HTTPConnection(BASE, PORT, timeout=4)
    try:
        conn.request(method, path, json.dumps(body) if body is not None else None,
                     {"Content-Type": "application/json"})
        response = conn.getresponse()
        return response.status, response.read()
    finally:
        conn.close()

def wait(check, seconds=45):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            result = check()
            if result:
                return result
        except OSError:
            pass
        time.sleep(.1)
    raise TimeoutError(check)

def mark(phase):
    marker = RUN / ("observe-" + phase)
    staging = RUN / (phase + ".tmp")
    staging.write_text(ID)
    staging.rename(marker)

def observed(name):
    error = RUN / "probe.error"
    if error.exists():
        raise RuntimeError(error.read_text())
    return (RUN / name).exists()

def start(logfile, phase):
    for key in ("SPRING_DATASOURCE_URL", "SPRING_PROFILES_ACTIVE", "SENTINELIQ_KAFKA_ENABLED"):
        if os.getenv(key):
            raise RuntimeError(f"Unset {key} for the local-default test")
    if DB.exists() != (phase == "recovered") or hashlib.sha256(JAR.read_bytes()).hexdigest() != expected:
        raise RuntimeError("Unexpected database or artifact")
    options = ["--sentineliq.outbox.initial-delay-ms=3600000"] if phase == "pending" else []
    proc = subprocess.Popen(["java", f"-Dsentineliq.gate.id={OWNER}", f"-javaagent:{RUN / 'probe.jar'}={phase}", "-jar", str(JAR), "--server.address=127.0.0.1",
                             f"--server.port={PORT}", "--spring.application.admin.enabled=true",
                             "--sentineliq.kafka.enabled=false", "--sentineliq.telemetry.enabled=false",
                             "--spring.datasource.url=jdbc:h2:file:./data/sentineliq;WRITE_DELAY=0;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE",
                             *options], cwd=RUN, stdout=logfile, stderr=subprocess.STDOUT)
    try:
        def ready():
            if proc.poll() is not None:
                raise RuntimeError("JAR exited during startup")
            return request("GET", "/actuator/health/readiness")[0] == 200
        wait(ready)
        if not DB.is_file() or not json.loads(request("GET","/api/system/health")[1])["metrics"]["databaseWriteReady"]:
            raise RuntimeError("Missing database or write readiness")
        return proc
    except BaseException:
        proc.kill()
        proc.wait()
        raise

def event(event_id):
    return dict(eventId=event_id, source="verification", service="phase-verification",
                eventType="http_request", message=MESSAGE, attributes={"httpStatus": 200},
                occurredAt=datetime.now(timezone.utc).isoformat())

def stream_frame(stream):
    frame = {}
    while True:
        line = stream.readline()
        if not line:
            raise EOFError("stream closed")
        line = line.decode().strip()
        if not line and frame:
            return frame
        if ":" in line:
            key, value = line.split(":", 1)
            frame[key] = value.strip()

def run():
    global PORT, expected
    if os.name != "nt" or not __debug__ or RUN.resolve().is_relative_to(ROOT):
        raise RuntimeError("Use Windows with assertions enabled and private TEMP outside this project")
    expected = hashlib.sha256(JAR.read_bytes()).hexdigest()
    subprocess.run(["java",str(Path(__file__).resolve().with_name("CheckLocalStorage.java"))], cwd=RUN, check=True)
    print("Test directory", RUN, flush=True)
    print("JAR SHA256", hashlib.sha256(JAR.read_bytes()).hexdigest(), flush=True)
    subprocess.run(["javac", "-d", str(RUN), str(Path(__file__).with_name("RecoveryProbe.java"))], check=True)
    (RUN / "manifest").write_text("Premain-Class: RecoveryProbe\n\n")
    subprocess.run(["jar", "cfm", "probe.jar", "manifest", "RecoveryProbe.class"], cwd=RUN, check=True)
    with socket.socket() as check:
        check.bind((BASE, 0))
        PORT = check.getsockname()[1]
    with (RUN / "first.log").open("wb") as log:
        first = start(log, "pending")
        try:
            mark("pending")
            wait(lambda: observed("armed"))
            code, raw = request("POST", "/api/ingest/events", {"events": [event(ID)]})
            assert code == 200 and json.loads(raw)["eventIds"] == [ID], raw
            wait(lambda: observed("pending.ok"), 5)
            print("Committed RAW payload and INGESTED receipt, zero normalized rows", flush=True)
        finally:
            first.kill()  # TerminateProcess on Windows, no shutdown hook.
            first.wait()
    with (RUN / "second.log").open("wb") as log:
        second = start(log, "recovered")
        try:
            wait(lambda: request("GET", "/api/events/" + ID)[0] == 200)
            assert json.loads(request("GET", "/api/events/" + ID)[1])["message"] == MESSAGE
            conn = http.client.HTTPConnection(BASE, PORT, timeout=12)
            try:
                conn.request("GET", "/api/stream")
                stream = conn.getresponse()
                assert stream.status == 200 and stream_frame(stream)["event"] == "CONNECTED"
                replay = json.loads(request("POST", "/api/ingest/events", {"events": [event(ID)]})[1])
                assert replay["duplicates"] == 1 and replay["accepted"] == 0, replay
                fresh = ID + "-live"
                assert json.loads(request("POST", "/api/ingest/events", {"events": [event(fresh)]})[1])["accepted"] == 1
                for _ in range(20):
                    frame = stream_frame(stream)
                    if frame.get("event") == "EVENT_INGESTED" and frame.get("id") == fresh:
                        break
                else:
                    raise AssertionError("Missing committed live event")
            finally:
                conn.close()
            wait(lambda: request("GET", "/api/events/" + fresh)[0] == 200)
            code, overview = request("GET", "/api/analytics/overview")
            assert code == 200 and json.loads(overview)["totalEventsCount"] >= 2
            assert request("GET", "/dashboard")[0] == 200
            mark("recovered")
            wait(lambda: observed("recovered.ok"))
            print("PASS same database, automatic normalization once, committed write after restart, "
                  "duplicate suppressed, zero incidents, live SSE and dashboard API verified", flush=True)
        finally:
            subprocess.run(["java", "--add-modules","jdk.attach",str(Path(__file__).with_name("GracefulGateStop.java")),
                            str(second.pid),OWNER],check=True,timeout=40)
            if second.wait(timeout=90) != 0:
                raise RuntimeError("Graceful shutdown failed")

if __name__ == "__main__":
    run()
