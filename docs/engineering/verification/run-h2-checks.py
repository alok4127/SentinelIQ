"""Compile current sources and run the data-only diagnostics using already cached jars."""
import os
from pathlib import Path
import subprocess
import tempfile
import xml.etree.ElementTree as ET


def run(tool, arguments, output):
    # A Java argument file avoids the Windows command-line length limit.
    argfile = output / (tool + ".args")
    argfile.write_text("\n".join('"' + str(arg).replace("\\", "/") + '"' for arg in arguments), encoding="utf-8")
    result = subprocess.run([tool, "@" + str(argfile)], check=False)
    print(f"{tool} {arguments[-1]} exit={result.returncode}", flush=True)
    if result.returncode:
        raise SystemExit(result.returncode)


def main():
    here = Path(__file__).resolve().parent
    backend = here.parents[2] / "backend"
    reports = sorted((backend / "target/surefire-reports").glob("TEST-*.xml"))
    if not reports:
        raise SystemExit("Missing cached dependency classpath in backend/target/surefire-reports")
    entry = ET.parse(reports[0]).find(".//property[@name='java.class.path']")
    if entry is None:
        raise SystemExit("Surefire report has no recorded dependency classpath")
    jars = [path for path in entry.get("value", "").split(os.pathsep) if path.endswith(".jar")]
    if not jars or any(not Path(path).is_file() for path in jars):
        raise SystemExit("The recorded dependency jars must already exist on this machine")
    sources = sorted((backend / "src").rglob("*.java"))
    checks = ["IngestionSqlChecks", "AnalyticsTiming"]
    print(f"Compiling {len(sources)} current main/test sources and {len(checks)} diagnostics; cached jars from {reports[0].name}", flush=True)
    with tempfile.TemporaryDirectory() as temp:
        output = Path(temp)
        run("javac", ["--release", "17", "-parameters", "-encoding", "UTF-8", "-cp", os.pathsep.join(jars),
                      "-d", temp, *sources, *(here / (name + ".java") for name in checks)], output)
        classpath = os.pathsep.join([temp, str(backend / "src/main/resources"), *jars])
        for name in checks:
            run("java", ["-cp", classpath, name], output)


if __name__ == "__main__":
    main()
