CREATE TABLE "gsc_keyword_daily_snapshots" (
	"connection_id" text NOT NULL,
	"date" text NOT NULL,
	"query_count" integer NOT NULL,
	"rows_json" text NOT NULL,
	CONSTRAINT "gsc_keyword_daily_snapshots_connection_id_date_pk" PRIMARY KEY("connection_id","date")
);
--> statement-breakpoint
CREATE TABLE "gsc_keyword_sync_state" (
	"connection_id" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"last_synced_date" text,
	"last_synced_at" text,
	"last_attempt_at" text,
	"last_error" text
);
--> statement-breakpoint
ALTER TABLE "gsc_keyword_daily_snapshots" ADD CONSTRAINT "gsc_keyword_daily_snapshots_connection_id_gsc_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."gsc_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gsc_keyword_sync_state" ADD CONSTRAINT "gsc_keyword_sync_state_connection_id_gsc_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."gsc_connections"("id") ON DELETE cascade ON UPDATE no action;