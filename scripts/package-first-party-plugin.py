#!/usr/bin/env python3
"""Package the tracked local plugin, optionally with the OpenClaw overlay."""
import argparse
import json
from pathlib import Path
import subprocess
import zipfile

parser = argparse.ArgumentParser()
parser.add_argument("output", type=Path)
parser.add_argument("--openclaw", action="store_true")
args = parser.parse_args()
repo = Path(__file__).resolve().parent.parent
plugin = repo / "plugins/openseo"
files = subprocess.check_output(
    ["git", "ls-files", "-z", "--", "plugins/openseo", "plugins/openclaw"], cwd=repo
).decode().split("\0")
entries = {}
for name in filter(None, files):
    path = repo / name
    if not path.is_file():
        continue
    if path.is_relative_to(plugin):
        relative = path.relative_to(plugin)
        if args.openclaw and relative.parts[0] in (".codex-plugin", ".cursor-plugin"):
            continue
        entries[str(relative)] = path.read_bytes()
    elif args.openclaw:
        # OpenClaw-specific instructions replace the common README.
        relative = path.relative_to(repo / "plugins/openclaw")
        entries[str(relative)] = path.read_bytes()
assert sum(name.startswith("skills/") and name.endswith("/SKILL.md") for name in entries) == 12
assert json.loads(entries[".mcp.json"])["mcpServers"]["openseo"]["url"].endswith("/mcp")
with zipfile.ZipFile(args.output, "w", zipfile.ZIP_DEFLATED) as archive:
    for name, content in entries.items():
        archive.writestr(name, content)
with zipfile.ZipFile(args.output) as archive:
    assert archive.testzip() is None
print(f"{args.output} ({len(entries)} files)")
