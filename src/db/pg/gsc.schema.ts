import { sql } from "drizzle-orm";
import {
  index,
  pgTable,
  text,
  uniqueIndex,
  boolean,
  integer,
  primaryKey,
} from "drizzle-orm/pg-core";
import { organization } from "./better-auth-schema";
import { projects } from "./app.schema";

// See src/db/pg/app.schema.ts for why timestamps are ISO-8601 UTC text.
const isoNow = sql`to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

// Connected Google Search Console property per project.
// OAuth tokens live in the better-auth `account` table under providerId
// "google-search-console"; this row only records which verified property maps
// to a project and whose grant to use when calling the GSC API.
export const gscConnections = pgTable(
  "gsc_connections",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // Stored verbatim from sites.list — "sc-domain:example.com",
    // "https://example.com/", or "sc-creator-profile:...". Never normalize;
    // GSC matches it byte-for-byte.
    siteUrl: text("site_url").notNull(),
    // Populated from sites.list `platformProperty` for social/video properties
    // (e.g. platform "youtube", handle "@channel"); null for website properties.
    platform: text("platform"),
    platformHandle: text("platform_handle"),
    // Whose google-search-console grant getAccessToken should use.
    connectedByUserId: text("connected_by_user_id").notNull(),
    gscAccountId: text("gsc_account_id"),
    connectedAccountEmail: text("connected_account_email"),
    createdAt: text("created_at").notNull().default(isoNow),
    updatedAt: text("updated_at").notNull().default(isoNow),
  },
  (table) => [
    // One selected property per project in v1; switching replaces the row.
    uniqueIndex("gsc_connections_project_idx").on(table.projectId),
    index("gsc_connections_organization_idx").on(table.organizationId),
    index("gsc_connections_connector_idx")
      .on(table.connectedByUserId, table.gscAccountId)
      .concurrently(),
  ],
);

// Daily snapshots belong to a specific connected website. Disconnecting or
// changing the property removes both the schedule and its stored data.
export const gscKeywordSyncState = pgTable("gsc_keyword_sync_state", {
  connectionId: text("connection_id")
    .primaryKey()
    .references(() => gscConnections.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  lastSyncedDate: text("last_synced_date"),
  lastSyncedAt: text("last_synced_at"),
  lastAttemptAt: text("last_attempt_at"),
  lastError: text("last_error"),
});

export const gscKeywordDailySnapshots = pgTable(
  "gsc_keyword_daily_snapshots",
  {
    connectionId: text("connection_id")
      .notNull()
      .references(() => gscConnections.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    queryCount: integer("query_count").notNull(),
    rowsJson: text("rows_json").notNull(),
  },
  (table) => [primaryKey({ columns: [table.connectionId, table.date] })],
);
