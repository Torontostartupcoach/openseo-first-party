import {
  hasDataforseoAccess,
  hasProviderAccess,
  hasLighthouseAccess,
} from "@/server/lib/provider-access";
import { isEveryAppServerAuthMode } from "@/server/lib/runtime-env";

export type ToolAvailability = {
  firstParty: boolean;
  context: boolean;
  lighthouse: boolean;
};

// The same deployment capability check governs chat and external MCP clients.
export async function getToolAvailability(): Promise<ToolAvailability> {
  if (await isEveryAppServerAuthMode())
    return { firstParty: false, context: true, lighthouse: true };
  const [dataforseo, context, lighthouse] = await Promise.all([
    hasDataforseoAccess(),
    hasProviderAccess("context"),
    hasLighthouseAccess(),
  ]);
  return { firstParty: !dataforseo, context, lighthouse };
}

const firstPartyTools = new Set([
  "whoami",
  "list_projects",
  "create_project",
  "archive_project",
  "get_project_context",
  "get_first_party_domain_overview",
  "update_project_context",
  "save_project_website_setup",
  "list_saved_keywords",
  "get_suggested_keywords",
  "save_keywords",
  "remove_saved_keywords",
  "read_public_site",
  "import_keyword_planner",
  "get_daily_keyword_history",
  "configure_daily_keyword_sync",
  "get_weekly_seo_schedule",
  "configure_weekly_seo_report",
  "get_site_audit_schedule",
  "configure_site_audit_schedule",
  "list_search_console_sites",
  "set_search_console_site",
  "get_search_console_performance",
  "inspect_urls",
  "list_google_analytics_properties",
  "set_google_analytics_property",
  "get_analytics_organic_overview",
  "get_analytics_organic_landing_pages",
  "get_analytics_traffic_acquisition",
  "get_analytics_conversions",
  "get_google_analytics_organic_overview",
  "get_google_analytics_organic_landing_pages",
  "get_google_analytics_traffic_acquisition",
  "get_google_analytics_key_events",
  "get_google_analytics_page_performance",
  "get_search_opportunities",
  "get_google_analytics_measurement_health",
  "get_google_analytics_ecommerce_performance",
  "get_google_analytics_site_search",
  "get_google_analytics_audience_breakdown",
  "run_site_audit",
  "list_site_audits",
  "delete_site_audit",
  "get_audit_status",
  "get_audit_issues",
  "get_audit_pages",
  "get_audit_lighthouse",
  "get_report_format",
  "save_report",
  "list_reports",
  "get_report",
  "set_report_sharing",
  "delete_report",
  "list_report_templates",
  "save_report_template",
  "delete_report_template",
  "submit_indexnow_urls",
]);

const contextTools = new Set([
  "scrape_page",
  "search_web",
  "map_website",
  "crawl_website",
  "research_web",
  "search_news",
  "get_brand_profile",
  "get_website_styleguide",
  "search_companies",
  "search_people",
  "enrich_person",
]);

export function isToolAvailable(name: string, availability?: ToolAvailability) {
  if (!availability) return true;
  if (contextTools.has(name)) return availability.context;
  if (name === "show_serp_results") return !availability.firstParty;
  return !availability.firstParty || firstPartyTools.has(name);
}
