#!/bin/sh
# Register each existing skills directory once with
# git config --local --add sharedSkills.directory /absolute/path/to/skills
# Run with --check for a read-only comparison. Never stage or delete files.
set -eu
cd "$(dirname "$0")/.."
exec python3 - "$@" <<'PY'
import argparse
from pathlib import Path
import subprocess
import sys
import tempfile

parser = argparse.ArgumentParser(description="Sync take-the-helm to configured skills directories")
parser.add_argument("--check", action="store_true")
args = parser.parse_args()
name = "take-the-helm"
source = Path("skills") / name
files = ("SKILL.md", "agents/openai.yaml", "references/overengineering.md", "evals/scenarios.md")


def contents(folder):
    if folder.is_symlink():
        parser.error(f"refusing symlink: {folder}")
    result = {}
    for item in folder.rglob("*"):
        if item.is_symlink() or not (item.is_dir() or item.is_file()):
            parser.error(f"unexpected file type: {item}")
        if item.is_file():
            result[str(item.relative_to(folder))] = item.read_bytes()
    return result


expected = contents(source)
if set(expected) != set(files):
    parser.error("review the source file list before distributing")
config = subprocess.run(["git", "config", "--local", "--null", "--get-all",
                         "sharedSkills.directory"], capture_output=True, text=True, timeout=10)
if config.returncode or not config.stdout:
    parser.error("set git config --local --add sharedSkills.directory /absolute/path/to/skills")
pending = []
for value in config.stdout.rstrip("\0").split("\0"):
    root = Path(value)
    if not root.is_absolute() or not root.is_dir() or root.resolve() != root:
        parser.error(f"expected a real absolute skills directory: {root}")
    dest = root / name
    if source.resolve() in dest.parents or dest == source.resolve() or (dest.exists() and not dest.is_dir()):
        parser.error(f"invalid destination: {dest}")
    actual = contents(dest)
    extra = actual.keys() - expected.keys()
    if extra:
        parser.error(f"unexpected files in {dest}: {sorted(extra)}")
    changes = [f for f in files if actual.get(f) != expected[f]]
    if changes:
        print(f"drift: {dest}: {', '.join(changes)}")
        if not args.check:
            # A missing directory can be a local deletion of a tracked skill.
            paths = [f"{name}/{f}" for f in changes] if dest.exists() else [name]
            dirty = subprocess.check_output(
                ["git", "-C", str(root), "status", "--porcelain", "--untracked-files=all", "--ignored",
                 "--", *paths], timeout=10)
            if dirty:
                parser.error(f"review local changes first: {dest}")
        pending.append((dest, changes))
if args.check:
    sys.exit(int(bool(pending)))
for dest, changes in pending:
    for f in changes:
        target = dest / f
        target.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as tmp:
            tmp.write(expected[f])
        staged = Path(tmp.name)
        staged.chmod(0o644)
        staged.replace(target)
    if contents(dest) != expected:
        parser.error(f"verification failed: {dest}")
    print(f"updated: {dest}")
PY
