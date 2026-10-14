ALTER TABLE "user" ADD COLUMN "suspended_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "suspension_reason" text;
