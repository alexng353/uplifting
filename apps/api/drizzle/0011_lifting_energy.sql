ALTER TABLE "user_settings" ADD COLUMN "body_measurements" jsonb;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "avg_hr" double precision;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "max_hr" double precision;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "hr_sample_count" integer;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "watch_active_kcal" double precision;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "estimated_active_kcal" integer;