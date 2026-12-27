#!/bin/sh
# Install a local, opt-in delivery companion for a single OpenSEO project.
set -eu

if [ "$#" -lt 4 ] || [ "$#" -gt 6 ]; then
  echo "Usage: $0 PROJECT_ID PROJECT_LABEL GOG_ACCOUNT RECIPIENT [BASE_URL] [API_KEY_FILE]" >&2
  exit 2
fi

root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
project=$1
project_label=$2
account=$3
recipient=$4
base_url=${5:-http://localhost:3002}
api_key_file=${6:-}
if [ -n "$api_key_file" ]; then
  case "$api_key_file" in /*) ;; *) echo "Use an absolute API key file path" >&2; exit 2 ;; esac
  [ -f "$api_key_file" ] || { echo "API key file does not exist" >&2; exit 2; }
fi
case "$project" in
  *[!a-zA-Z0-9_-]*|'') echo "Invalid project ID" >&2; exit 2 ;;
esac
local_dir="$root/deploy/standalone/.weekly-email"
service="ai.openseo.weekly-seo-email.$project"
agents_dir="$HOME/Library/LaunchAgents"
destination="$agents_dir/$service.plist"
generated="$local_dir/$service.plist"
domain="gui/$(id -u)"
gog_path=$(command -v gog)
if launchctl print "$domain/$service" >/dev/null 2>&1 || [ -e "$destination" ]; then
  echo "Delivery job already exists: $service" >&2
  exit 1
fi
mkdir -p "$local_dir" "$agents_dir"
chmod 700 "$local_dir"
go build -o "$local_dir/weekly-report-mailer" "$root/scripts/weekly-report-mailer/main.go"

python3 - "$generated" "$local_dir" "$service" "$project" "$project_label" "$account" "$recipient" "$gog_path" "$base_url" "$api_key_file" <<'PY'
import pathlib
import plistlib
import sys

filename, local, service, project, label, account, recipient, gog, base_url, api_key_file = sys.argv[1:]
base = pathlib.Path(local)
# Keep per-project state separate when the same instance contains several
# scheduled reports. The initial receipt path is shared with manual delivery.
data = {
    "Label": service,
    "ProgramArguments": [
        str(base / "weekly-report-mailer"),
        "--base", base_url,
        "--project", project,
        "--label", label,
        "--account", account,
        "--recipient", recipient,
        "--gog", gog,
        "--state-dir", str(base / ("receipts-" + project)),
    ],
    "RunAtLoad": True,
    "StartInterval": 300,
    "StandardOutPath": str(base / (service + ".log")),
    "StandardErrorPath": str(base / (service + ".errors.log")),
}
if api_key_file:
    data["ProgramArguments"].extend(["--api-key-file", api_key_file])
pathlib.Path(filename).write_bytes(plistlib.dumps(data))
PY
chmod 600 "$generated"
plutil -lint "$generated"
install -m 600 "$generated" "$destination"
launchctl bootstrap "$domain" "$destination"
launchctl print "$domain/$service" | sed -n '1,24p'
