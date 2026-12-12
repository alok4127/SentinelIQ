"""Report public OSV advisories for Maven coordinates in an existing Spring Boot JAR."""
import hashlib
import argparse
import concurrent.futures
import json
from pathlib import Path
import urllib.request
import zipfile


def query(url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=45) as response:
        return json.load(response)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("jar", type=Path)
    parser.add_argument("repository", type=Path)
    args = parser.parse_args()
    with zipfile.ZipFile(args.jar) as jar:
        names = {Path(n).name for n in jar.namelist() if n.startswith("BOOT-INF/lib/") and n.endswith(".jar")}
    coords = {}
    for p in args.repository.rglob("*.jar"):
        if p.name in names:
            group, artifact, version = p.parent.parent.parent, p.parent.parent.name, p.parent.name
            gav = (".".join(group.relative_to(args.repository).parts) + ":" + artifact, version)
            if p.name in coords and coords[p.name] != gav:
                raise ValueError("Ambiguous coordinate " + p.name)
            coords[p.name] = gav
    # Boot's repackager can embed its own jarmode library without a separate cached artifact.
    for name in names - coords.keys():
        if name.startswith("spring-boot-jarmode-tools-"):
            coords[name] = ("org.springframework.boot:spring-boot-jarmode-tools", name.removeprefix("spring-boot-jarmode-tools-").removesuffix(".jar"))
    if names != coords.keys():
        raise ValueError("Unmapped libraries: " + str(names - coords.keys()))
    queries = [{"package": {"name": n, "ecosystem": "Maven"}, "version": v} for n, v in sorted(coords.values())]
    results = query("https://api.osv.dev/v1/querybatch", {"queries": queries})["results"]
    pairs = [(q, v["id"]) for q, row in zip(queries, results, strict=True) for v in row.get("vulns", [])]
    ids = sorted({advisory for _, advisory in pairs})
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        details = dict(zip(ids, pool.map(lambda i: query("https://api.osv.dev/v1/vulns/" + i), ids)))
    print("# Packaged runtime dependency audit\n")
    print(f"Artifact: {args.jar.name}. SHA-256: {hashlib.sha256(args.jar.read_bytes()).hexdigest()}.\n")
    print(f"Compared {len(queries)} packaged library coordinates with OSV. Found {len(pairs)} package/advisory matches. Version matches establish inventory exposure. Reachability needs configuration-specific review.\n")
    print("| Library | Version | Advisory | Severity | Issue | Published fixes across branches |")
    print("| --- | --- | --- | --- | --- | --- |")
    for q, i in pairs:
        d = details[i]
        name = q["package"]["name"]
        fixes = sorted({e["fixed"] for a in d["affected"] if a["package"]["name"] == name
                        for r in a.get("ranges", []) for e in r["events"] if "fixed" in e})
        print(f"| {name} | {q['version']} | [{i}](https://osv.dev/vulnerability/{i}) | {d.get('database_specific', {}).get('severity','Unrated')} | {d.get('summary','See advisory').replace('|','/')} | {', '.join(fixes) or 'See advisory'} |")


if __name__ == "__main__":
    main()
