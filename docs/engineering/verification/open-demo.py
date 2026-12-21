"""One-click local console using an in-memory database and a JVM-assigned loopback port."""
import http.client
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
JAR = ROOT / "backend/target/sentineliq-backend-1.0.0.jar"


def open_when_ready(port, process):
    for _ in range(60):
        if process.poll() is not None:
            return
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
        try:
            conn.request("GET", "/actuator/health/readiness")
            response = conn.getresponse()
            if response.status == 200 and json.load(response).get("status") == "UP":
                url = f"http://127.0.0.1:{port}/dashboard?window=15m"
                print("Demo ready. Keep this window open. Press Ctrl+C to stop.", url, flush=True)
                webbrowser.open_new_tab(url)
                return
        except (OSError, ValueError, http.client.HTTPException):
            pass
        finally:
            conn.close()
        time.sleep(1)
    print("The server started but did not report write readiness. Check the console.", flush=True)


def main():
    subprocess.run([sys.executable, str(HERE / "prepare-local.py")], check=True)
    print("Starting a temporary Sentinel IQ demo. Saved incidents are untouched.", flush=True)
    env = {k:v for k,v in os.environ.items() if not k.upper().startswith(
        ("SPRING_", "SENTINELIQ_", "REDIS_", "KAFKA_", "CORS_ALLOWED_ORIGINS"))}
    args = ["java", "-jar", str(JAR), "--server.address=127.0.0.1", "--server.port=0",
            "--spring.profiles.active=local", "--sentineliq.kafka.enabled=false",
            "--spring.datasource.url=jdbc:h2:mem:demo;DB_CLOSE_DELAY=-1;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE"]
    with tempfile.TemporaryDirectory(prefix="siq-demo-") as folder:
        with subprocess.Popen(args, cwd=folder, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                              text=True, errors="replace") as process:
            started = False
            try:
                for line in process.stdout:
                    print(line, end="", flush=True)
                    match = re.search(r"Tomcat started on port (\d+) \(http\)", line)
                    if match and not started:
                        started = True
                        threading.Thread(target=open_when_ready, args=(int(match[1]),process), daemon=True).start()
                return process.wait()
            except KeyboardInterrupt:
                # Windows sends the console interrupt to the JVM as well.
                print("Stopping demo...", flush=True)
                return process.wait()


if __name__ == "__main__":
    sys.exit(main())
