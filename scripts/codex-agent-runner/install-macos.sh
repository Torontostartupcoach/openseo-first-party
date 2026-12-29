#!/bin/sh
# Install the local model-step runner for the existing standalone Docker stack.
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
local_dir="$root/deploy/standalone/.codex-agent"
envfile="$root/deploy/standalone/.env"
service="ai.openseo.codex-agent"
domain="gui/$(id -u)"
plist="$HOME/Library/LaunchAgents/$service.plist"
codex_path=$(command -v codex)
model=${1:-}
if [ "$model" = "--help" ] || [ "$model" = "-h" ]; then
  echo "Usage: $0 [CODEX_MODEL]"
  echo "Recommended: gpt-6.1-terra (when available in your Codex account)."
  echo "Pass any supported Codex model ID, or omit it to use the account default."
  exit 0
fi
[ "$#" -le 1 ] || { echo "Usage: $0 [CODEX_MODEL]" >&2; exit 2; }
if ! env -u OPENAI_API_KEY -u CODEX_API_KEY "$codex_path" login status 2>&1 | grep -q 'Logged in using ChatGPT'; then
  echo "Sign in with ChatGPT using codex login on this host." >&2
  exit 1
fi
[ -f "$envfile" ] || { echo "Install OpenSEO standalone Docker first." >&2; exit 1; }
mkdir -p "$local_dir" "$HOME/Library/LaunchAgents"
chmod 700 "$local_dir"
(
  cd "$root/scripts/codex-agent-runner"
  go build -o "$local_dir/codex-agent-runner" .
)
python3 - "$local_dir" "$plist" "$envfile" "$service" "$codex_path" "$model" <<'PY'
import os, pathlib, plistlib, secrets, sys
local, plist, envfile, label, codex, model = sys.argv[1:]
local = pathlib.Path(local)
secret_file = local / "runner.secret"
if not secret_file.exists():
    fd = os.open(secret_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as out:
        out.write(secrets.token_hex(32))
secret_file.chmod(0o600)
secret = secret_file.read_text().strip()
if len(secret) < 32: raise SystemExit("Invalid existing runner secret")
settings = {
    "AGENT_EXECUTOR": "codex-cli",
    "CODEX_AGENT_RUNNER_URL": "http://host.docker.internal:18974",
    "CODEX_AGENT_RUNNER_SECRET": secret,
}
p = pathlib.Path(envfile)
lines = [line for line in p.read_text().splitlines() if line.partition("=")[0] not in settings]
p.write_text("\n".join(lines + [f"{key}={value}" for key,value in settings.items()]) + "\n")
p.chmod(0o600)
config = {
    "Label": label,
    "ProgramArguments": [str(local / "codex-agent-runner"), "--listen", "127.0.0.1:18974", "--codex", codex, "--secret-file", str(secret_file)],
    "EnvironmentVariables": {"PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin", "HOME": str(pathlib.Path.home())},
    "RunAtLoad": True,
    "KeepAlive": True,
    "StandardOutPath": str(local / "runner.log"),
    "StandardErrorPath": str(local / "runner.errors.log"),
}
if model:
    config["ProgramArguments"].extend(["--model", model])
pathlib.Path(plist).write_bytes(plistlib.dumps(config))
pathlib.Path(plist).chmod(0o600)
PY
plutil -lint "$plist"
if launchctl print "$domain/$service" >/dev/null 2>&1; then
  launchctl bootout "$domain/$service"
fi
launchctl bootstrap "$domain" "$plist"
echo "Codex CLI runner installed. Reinitialize the existing OpenSEO containers to activate the configured executor."
