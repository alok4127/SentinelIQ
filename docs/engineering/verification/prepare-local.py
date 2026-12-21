"""Build missing local artifacts without cleaning the checkout or opening an H2 file."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[3]
JAR = ROOT / 'backend/target/sentineliq-backend-1.0.0.jar'
CHECK = Path(__file__).with_name('check-local-package.py')


def check(path):
    subprocess.run([sys.executable, str(CHECK), str(path)], check=True)


def prepare():
    if not shutil.which('java'):
        raise RuntimeError('Java 17 is required on PATH.')
    if JAR.exists():
        check(JAR)
        return
    npm, mvn = (shutil.which(x) for x in ('npm.cmd', 'mvn.cmd'))
    if not npm or not mvn or not shutil.which('javac'):
        raise RuntimeError('Cannot build. Check npm, mvn and javac on PATH.')
    print('First launch. Building the console and server. No database will be opened during build.', flush=True)
    with tempfile.TemporaryDirectory(prefix='siq-first-build-') as folder:
        stage = Path(folder)
        for name in ('frontend', 'backend'):
            target = stage / name
            target.mkdir()
            source = ROOT / name
            shutil.copytree(source / 'src', target / 'src')
            files = ['pom.xml'] if name == 'backend' else [
                'package.json', 'package-lock.json', 'index.html', 'tsconfig.json',
                'tsconfig.node.json', 'vite.config.ts', 'tailwind.config.js', 'postcss.config.js']
            for filename in files:
                shutil.copyfile(source / filename, target / filename)
        subprocess.run([npm, 'ci', '--prefer-offline', '--no-audit', '--no-fund'], cwd=stage/'frontend', check=True)
        subprocess.run([npm, 'run', 'build'], cwd=stage/'frontend', check=True)
        subprocess.run([mvn, '-B', '-ntp', '-Dmaven.test.skip=true', 'package'], cwd=stage/'backend', check=True)
        built = stage / 'backend/target' / JAR.name
        check(built)
        JAR.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=JAR.parent, delete=False) as dest:
            temporary = Path(dest.name)
            with built.open('rb') as source:
                shutil.copyfileobj(source, dest)
        try:
            check(temporary)
            if not JAR.exists():
                temporary.rename(JAR)
        finally:
            temporary.unlink(missing_ok=True)
        check(JAR)


if __name__ == '__main__':
    try:
        prepare()
    except (OSError, RuntimeError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
