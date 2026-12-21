"""Run the desktop server in this console and open only a ready Sentinel IQ page."""
import http.client
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
import webbrowser

ROOT = Path(__file__).resolve().parents[3]


def get(port, path):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
    try:
        conn.request("GET", path)
        response = conn.getresponse()
        return response.read(16384) if response.status == 200 else b""
    finally:
        conn.close()


def ready(port):
    try:
        health = json.loads(get(port, "/actuator/health/readiness"))
        return (isinstance(health, dict) and health.get("status") == "UP"
                and b"<title>SentinelIQ" in get(port, "/dashboard"))
    except (OSError, ValueError, http.client.HTTPException):
        return False


def main():
    value = os.environ.get("PORT", "8080")
    if not value.isdecimal() or not 1 <= int(value) <= 65535:
        sys.exit("PORT must be between 1 and 65535.")
    port = int(value)
    url = f"http://127.0.0.1:{port}/dashboard"
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=1):
            occupied = True
    except (ConnectionRefusedError, TimeoutError):
        occupied = False

    process = None
    if occupied:
        print(f"Port {port} is in use. Checking for an existing Sentinel IQ server...", flush=True)
    else:
        if subprocess.call(["java", "docs/engineering/verification/CheckLocalStorage.java"], cwd=ROOT):
            sys.exit("Storage check failed. Check write access to data and close duplicate servers. "
                     "Open-SentinelIQ-Demo.cmd runs separately with temporary data.")
        print("Starting Sentinel IQ. Keep this window open. The browser will open when ready.", flush=True)
        process = subprocess.Popen(["java", "-jar", "backend/target/sentineliq-backend-1.0.0.jar",
                                    "--server.address=127.0.0.1", f"--server.port={port}"], cwd=ROOT)
    try:
        deadline = time.monotonic() + (15 if occupied else 120)
        while time.monotonic() < deadline:
            if process and process.poll() is not None:
                print("Server stopped before startup completed. Check the error above.")
                return process.returncode or 1
            if ready(port):
                print("Sentinel IQ ready.", url, flush=True)
                try:
                    webbrowser.open_new_tab(url)
                except (OSError, webbrowser.Error):
                    print("Open the address above manually.")
                break
            time.sleep(1)
        else:
            if occupied:
                sys.exit(f"No ready Sentinel IQ dashboard on busy port {port}. Check the original server window.")
            print("Startup is still incomplete. Check the logs and database readiness before opening", url, flush=True)
        return process.wait() if process else 0
    except KeyboardInterrupt:
        # Windows delivers Ctrl+C to Java in the same console for graceful shutdown.
        return process.wait() if process else 1


if __name__ == "__main__":
    sys.exit(main())
