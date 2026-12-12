"""Single request to the disposable production-profile backend. Never follows redirects."""
import argparse
import http.client
import json
import ssl
import sys
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port", type=int)
    parser.add_argument("path")
    parser.add_argument("identity", choices=["anonymous", "reader", "producer", "operator"])
    parser.add_argument("pki", type=Path)
    parser.add_argument("evidence", type=Path)
    parser.add_argument("--body", type=Path)
    args = parser.parse_args()
    method = "POST" if args.body else "GET"
    evidence = {"method": method, "path": args.path, "identity": args.identity,
                "status": None, "httpResponseReceived": False}
    exit_code = 0
    with args.evidence.open("x", encoding="utf-8") as output:
        try:
            stage = "load-ca"
            tls = ssl.create_default_context(cafile=str(args.pki / "server-ca.pem"))
            if args.identity != "anonymous":
                stage = "load-client-credentials"
                tls.load_cert_chain(args.pki / (args.identity + ".pem"), args.pki / (args.identity + "-key.pem"))
            stage = "prepare-request"
            headers = {"Content-Type": "application/json", "X-SentinelIQ-Request": "1"} if args.body else {}
            body = args.body.read_text(encoding="utf-8-sig").encode("utf-8") if args.body else None
            conn = http.client.HTTPSConnection("127.0.0.1", args.port, context=tls, timeout=20)
            try:
                stage = "request"
                conn.request(method, args.path, body=body, headers=headers)
                response = conn.getresponse()
                evidence.update(status=response.status, httpResponseReceived=True,
                                requestId=response.getheader("X-Request-Id"))
                stage = "read-response"
                evidence["body"] = response.read().decode("utf-8", "replace")
            finally:
                conn.close()
        except (OSError, ValueError, http.client.HTTPException) as failure:
            evidence.update(stage=stage, error=type(failure).__name__, detail=str(failure),
                            tlsReason=getattr(failure, "reason", None))
            if stage in ("load-ca", "load-client-credentials", "prepare-request"):
                exit_code = 1
        finally:
            json.dump(evidence, output, indent=2)
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
