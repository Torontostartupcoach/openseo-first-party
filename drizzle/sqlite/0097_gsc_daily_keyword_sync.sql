CREATE TABLE `gsc_keyword_daily_snapshots` (
	`connection_id` text NOT NULL,
	`date` text NOT NULL,
	`query_count` integer NOT NULL,
	`rows_json` text NOT NULL,
	PRIMARY KEY(`connection_id`, `date`),
	FOREIGN KEY (`connection_id`) REFERENCES `gsc_connections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `gsc_keyword_sync_state` (
	`connection_id` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`last_synced_date` text,
	`last_synced_at` text,
	`last_attempt_at` text,
	`last_error` text,
	FOREIGN KEY (`connection_id`) REFERENCES `gsc_connections`(`id`) ON UPDATE no action ON DELETE cascade
);
