ALTER TABLE "user_settings" ADD COLUMN "share_workout_details" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "user_sets" ADD COLUMN "layout" varchar(8);
