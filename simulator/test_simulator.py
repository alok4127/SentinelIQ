"""Standalone simulator checks. The TLS peer in these tests is a loopback HTTP fixture."""
import json
import ssl
import subprocess
import tempfile
import threading
import unittest
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from simulator import generate_event, make_transport, post_batch


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.observations.append((self.path, self.connection.getpeercert(),
                                         self.headers.get("X-SentinelIQ-Request"), body))
        if self.path == "/redirect":
            self.send_response(307)
            self.send_header("Location", "/unexpected")
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"accepted": len(body["events"]), "duplicates": 0, "rejected": 0}).encode())


class SimulatorTransportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temporary = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temporary.cleanup)
        cls.keys = Path(temporary.name)

        def openssl(*args):
            subprocess.run(["openssl", *args], cwd=cls.keys, check=True,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE)

        openssl("req", "-x509", "-newkey", "rsa:2048", "-noenc", "-days", "1",
                "-subj", "/CN=Simulator fixture CA", "-addext", "basicConstraints=critical,CA:TRUE",
                "-addext", "keyUsage=critical,keyCertSign,cRLSign", "-keyout", "ca.key", "-out", "ca.crt")
        for name, extensions in (("server", "subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth"),
                                 ("producer", "extendedKeyUsage=clientAuth")):
            (cls.keys / "extensions").write_text(extensions + "\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nauthorityKeyIdentifier=keyid", encoding="ascii")
            openssl("req", "-new", "-newkey", "rsa:2048", "-noenc", "-subj", "/CN=" + name,
                    "-keyout", name + ".key", "-out", name + ".csr")
            openssl("x509", "-req", "-in", name + ".csr", "-CA", "ca.crt", "-CAkey", "ca.key",
                    "-CAcreateserial", "-days", "1", "-extfile", "extensions", "-out", name + ".crt")

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.addClassCleanup(server.server_close)
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        context.load_cert_chain(cls.keys / "server.crt", cls.keys / "server.key")
        context.load_verify_locations(cafile=cls.keys / "ca.crt")
        context.verify_mode = ssl.CERT_REQUIRED
        server.socket = context.wrap_socket(server.socket, server_side=True)
        server.observations = []
        cls.server = server
        cls.url = f"https://127.0.0.1:{server.server_port}"
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        cls.addClassCleanup(thread.join, 5)
        cls.addClassCleanup(server.shutdown)

    def producer(self):
        return make_transport(self.url, self.keys / "producer.crt", self.keys / "producer.key", self.keys / "ca.crt")

    def test_authenticated_post_preserves_payload_and_write_header(self):
        item = generate_event("NORMAL", 1)
        result = post_batch(self.url + "/api/ingest/events", [item], self.producer())
        path, cert, intent, payload = self.server.observations[-1]
        self.assertEqual("/api/ingest/events", path)
        self.assertIn((("commonName", "producer"),), cert["subject"])
        self.assertEqual("1", intent)
        self.assertEqual({"events": [item]}, payload)
        self.assertEqual({"accepted": 1, "duplicates": 0, "rejected": 0}, result)

    def test_missing_client_identity_is_rejected_before_http(self):
        before = len(self.server.observations)
        with self.assertRaises(OSError):
            post_batch(self.url, [], make_transport(self.url, ca=self.keys / "ca.crt"))
        self.assertEqual(before, len(self.server.observations))

    def test_does_not_follow_redirects_with_client_credentials(self):
        before = len(self.server.observations)
        with self.assertRaises(urllib.error.HTTPError) as error:
            post_batch(self.url + "/redirect", [], self.producer())
        self.assertEqual(307, error.exception.code)
        error.exception.close()
        self.assertEqual(before + 1, len(self.server.observations))

    def test_refuses_certificate_options_on_http_and_incomplete_key_pairs(self):
        with self.assertRaises(ValueError):
            make_transport("http://127.0.0.1", "client.crt", "client.key")
        with self.assertRaises(ValueError):
            make_transport(self.url, "client.crt")
