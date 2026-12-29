#!/usr/bin/env python3
"""Read-only MCP smoke for all twelve first-party workflows.

Uses the existing project and original data. Only the synthetic fixture is
sent to import_keyword_planner, in preview mode. Writes summarized evidence
to stdout; no API key or raw project data is printed.
"""
import argparse
import json
import os
from pathlib import Path
import urllib.request

parser = argparse.ArgumentParser()
parser.add_argument("endpoint")
parser.add_argument("project_id")
parser.add_argument("public_url")
args = parser.parse_args()
headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream"}
if os.getenv("OPENSEO_MCP_API_KEY"):
    headers["Authorization"] = "Bearer " + os.environ["OPENSEO_MCP_API_KEY"]
checks = {}
data = {}


def rpc(method, params):
    request = urllib.request.Request(args.endpoint, headers=headers, data=json.dumps(
        {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
    ).encode())
    with urllib.request.urlopen(request, timeout=90) as response:
        body = response.read().decode()
    if body.startswith("event:") or body.startswith("data:"):
        body = next(line[6:] for line in body.splitlines() if line.startswith("data: "))
    payload = json.loads(body)
    if "error" in payload:
        raise RuntimeError(payload["error"].get("message", "MCP error"))
    return payload["result"]


def call(name, **params):
    try:
        result = rpc("tools/call", {"name": name, "arguments": {"projectId": args.project_id, **params}})
        if result.get("isError"):
            raise RuntimeError(result.get("content", [{}])[0].get("text", "tool error")[:300])
        structured = result.get("structuredContent", {})
        checks[name] = {
            "ok": True,
            "fields": sorted(structured),
            "array_counts": {k: len(v) for k, v in structured.items() if isinstance(v, list)},
        }
        data[name] = structured
        return structured
    except Exception as error:
        checks[name] = {"ok": False, "error": str(error)}
        return {}


catalog = rpc("tools/list", {})
names = {tool["name"] for tool in catalog["tools"]}
unavailable = {"research_keywords", "get_keyword_metrics", "get_serp_results",
               "get_backlinks_overview", "run_rank_tracker", "run_ai_visibility_check"}
assert not names & unavailable, f"Unconfigured tools exposed: {names & unavailable}"

context = call("get_project_context")
saved = call("list_saved_keywords", limit=250)
call("get_suggested_keywords")
gsc = call("get_search_console_performance", dateRange="last_28_days",
           dimensions=["query", "page"], dataState="final", rowLimit=100)
overview = call("get_analytics_organic_overview", trend="weekly")
call("get_analytics_conversions", comparePreviousPeriod=True)
daily = call("get_daily_keyword_history", limit=100)
audit_schedule = call("get_site_audit_schedule")
audits = call("list_site_audits")
audit = next((a for a in audits.get("audits", []) if a.get("status") == "completed"), {})
if audit:
    call("get_audit_status", auditId=audit["id"])
    call("get_audit_issues", auditId=audit["id"])
    call("get_audit_pages", auditId=audit["id"], limit=20)
    call("get_audit_lighthouse", auditId=audit["id"])
weekly = call("get_weekly_seo_schedule")
reports = call("list_reports", limit=5)
if reports.get("reports"):
    call("get_report", reportId=reports["reports"][0]["id"])
call("get_report_format")
public = call("read_public_site", url=args.public_url, maxPages=1)
fixture = Path(__file__).resolve().parent.parent / "tests/fixtures/keyword-planner-first-party-demo.tsv"
preview = call("import_keyword_planner", text=fixture.read_text(encoding="utf-16"), preview=True)

workflows = {
    "keyword-research": ["list_saved_keywords", "get_search_console_performance", "get_suggested_keywords", "import_keyword_planner"],
    "keyword-clustering": ["list_saved_keywords", "get_search_console_performance", "get_audit_pages"],
    "seo-coach": ["get_project_context", "get_search_console_performance", "get_analytics_organic_overview", "get_analytics_conversions"],
    "seo-audit": ["list_site_audits", "get_audit_status", "get_audit_issues", "get_audit_pages", "get_audit_lighthouse"],
    "seo-project-setup": ["get_project_context", "list_saved_keywords", "get_daily_keyword_history", "get_site_audit_schedule", "get_weekly_seo_schedule"],
    "seo-report": ["get_weekly_seo_schedule", "get_report", "get_report_format", "get_analytics_organic_overview", "get_search_console_performance"],
    "competitor-analysis": ["get_project_context", "read_public_site", "get_search_console_performance"],
    "competitive-landscape": ["get_project_context", "read_public_site", "list_saved_keywords"],
    "link-prospecting": ["get_project_context", "read_public_site", "get_audit_pages"],
    "local-seo": ["get_search_console_performance", "list_saved_keywords", "get_audit_pages"],
    "ai-prompt-research": ["get_project_context", "list_saved_keywords", "get_search_console_performance"],
    "ai-visibility-audit": ["get_project_context", "read_public_site", "get_audit_pages"],
}
workflow_results = {name: {"tool_path_passed": all(checks.get(tool, {}).get("ok") for tool in tools), "tools": tools}
                    for name, tools in workflows.items()}
print(json.dumps({
    "project_id": args.project_id, "endpoint": args.endpoint, "catalog_count": len(names),
    "unavailable_paid_tools_hidden": sorted(unavailable),
    "connections": {k: bool(v.get("connected")) for k, v in context.get("connections", {}).items()},
    "saved_keywords": saved.get("totalCount"),
    "planner_rows": sum(bool(row.get("planner")) for row in saved.get("rows", [])),
    "daily_sync_enabled": daily.get("enabled"), "daily_rows": daily.get("totalRows"),
    "daily_date": daily.get("selectedDate"), "audit_count": len(audits.get("audits", [])),
    "latest_completed_audit": audit.get("id"), "lighthouse_available": audit_schedule.get("canRunLighthouse"),
    "weekly_enabled": weekly.get("enabled"), "saved_reports": reports.get("totalCount"),
    "public_pages_read": len(public.get("pages", [])), "public_blocked": public.get("blocked"),
    "preview_count": preview.get("keywordCount"), "preview_only": preview.get("preview"),
    "calls": checks, "workflow_tool_paths": workflow_results,
    "scope": "MCP data-path smoke; no built-in model turn, no schedule or project writes, no live competitor/AI visibility metric claims"
}, indent=2))
