CREATE TABLE `weekly_seo_report_schedules` (
	`project_id` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`requested_by_user_id` text NOT NULL,
	`next_run_at` text,
	`last_report_id` text,
	`last_error` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`last_report_id`) REFERENCES `reports`(`id`) ON UPDATE no action ON DELETE set null
);
