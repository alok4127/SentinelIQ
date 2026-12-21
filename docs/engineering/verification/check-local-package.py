"""Check that the local launcher has a current, runnable dashboard archive."""
import re
import sys
from zipfile import BadZipFile, ZipFile


def main(path):
    classes = "BOOT-INF/classes/"
    required = (
        "org/springframework/boot/loader/launch/JarLauncher.class",
        classes + "db/migration/V4__investigation_lookup.sql",
        classes + "io/sentineliq/application/service/IngestionWriteHealthIndicator.class",
        classes + "io/sentineliq/application/service/RuntimeTelemetryCollector.class",
    )
    try:
        with ZipFile(path) as jar:
            names = set(jar.namelist())
            missing = set(required).difference(names)
            if missing:
                raise ValueError("Required entries missing: " + ", ".join(sorted(missing)))
            corrupt = jar.testzip()
            if corrupt is not None:
                raise ValueError("Corrupt archive entry: " + corrupt)
            html = jar.read(classes + "static/index.html").decode("utf-8")
            assets = re.findall(r'(?:src|href)="(/assets/[^"]+)"', html)
            if not assets or any(classes + "static" + asset not in names for asset in assets):
                raise ValueError("The dashboard build is incomplete.")
    except (BadZipFile, KeyError, OSError, ValueError) as error:
        print(f"Package check failed: {error}", file=sys.stderr)
        return 1
    print("Local application package verified.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
