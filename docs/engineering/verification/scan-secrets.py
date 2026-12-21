"""Local signature check for project sources. Never print matched values."""
import os
import re
from pathlib import Path

root = Path(__file__).resolve().parents[3]
ignored = {'.git','.idea','.vscode','.local','node_modules','target','dist','data','backups',
           '__pycache__','test-results','playwright-report'}
patterns = [
    re.compile(r"-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----\s*$"),
    re.compile(r"\b(?:gh[pousr]_[\w]{36,}|github_pat_[\w]{50,}|AKIA[A-Z0-9]{16}|sk-[\w-]{32,})\b"),
    re.compile(r'''(?i)\b(?:password|passwd|secret|api[_-]?key|access[_-]?token)["']?\s*[:=]\s*["'][a-z0-9+/=_!@-]{16,}["']''')
]
files = matches = 0
for directory, children, names in os.walk(root):
    children[:] = [name for name in children if name not in ignored and not (Path(directory)/name).is_symlink()]
    for name in names:
        path = Path(directory)/name
        if path.is_symlink() or path.suffix.lower() in {'.zip','.png','.log','.jar','.jpg','.pyc','.class'}:
            continue
        files += 1
        if path.suffix.lower() in {'.key','.p12','.jks','.pfx'}:
            print(path.relative_to(root), 'credential file')
            matches += 1
            continue
        with path.open(encoding='utf-8',errors='replace') as source:
            for number,line in enumerate(source,1):
                if any(pattern.search(line) for pattern in patterns):
                    print(path.relative_to(root), number, 'possible credential')
                    matches += 1
print(f'Scanned {files} source files, {matches} possible secrets')
raise SystemExit(int(matches > 0))
