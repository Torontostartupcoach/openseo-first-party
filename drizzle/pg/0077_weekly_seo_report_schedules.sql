CREATE TABLE "weekly_seo_report_schedules" (
	"project_id" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"requested_by_user_id" text NOT NULL,
	"next_run_at" text,
	"last_report_id" text,
	"last_error" text
);
--> statement-breakpoint
ALTER TABLE "weekly_seo_report_schedules" ADD CONSTRAINT "weekly_seo_report_schedules_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_seo_report_schedules" ADD CONSTRAINT "weekly_seo_report_schedules_last_report_id_reports_id_fk" FOREIGN KEY ("last_report_id") REFERENCES "public"."reports"("id") ON DELETE set null ON UPDATE no action;