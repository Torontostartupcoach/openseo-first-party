import { expect, it, vi } from "vitest";
import { registerOpenSeoTools } from "./catalog";
import { createAgentTools } from "@/server/features/agent/tools";

vi.mock("cloudflare:workers", () => ({ env: {}, waitUntil: vi.fn() }));

it("exposes first-party workflow tools and excludes unconfigured paid lookups from both catalogs", () => {
  const availability = { firstParty: true, context: false, lighthouse: true };
  const names: string[] = [];
  registerOpenSeoTools((tool) => names.push(tool.name), { availability });
  const { tools } = createAgentTools("selected", [], undefined, availability);
  for (const required of [
    "read_public_site",
    "list_saved_keywords",
    "import_keyword_planner",
    "get_daily_keyword_history",
    "get_weekly_seo_schedule",
    "get_site_audit_schedule",
    "get_search_console_performance",
    "get_analytics_organic_overview",
    "run_site_audit",
    "get_audit_lighthouse",
    "save_report",
  ]) {
    expect(names).toContain(required);
    expect(tools).toHaveProperty(required);
  }
  for (const unavailable of [
    "research_keywords",
    "get_keyword_metrics",
    "get_serp_results",
    "run_rank_tracker",
    "get_backlinks_overview",
    "run_ai_visibility_check",
    "search_web",
    "scrape_page",
  ]) {
    expect(names).not.toContain(unavailable);
    expect(tools).not.toHaveProperty(unavailable);
  }
});
