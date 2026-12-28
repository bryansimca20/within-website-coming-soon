ALTER TABLE "waitlist_settings" ADD COLUMN IF NOT EXISTS "opens_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "waitlist_settings" DROP CONSTRAINT IF EXISTS "waitlist_settings_opens_after_close";--> statement-breakpoint
ALTER TABLE "waitlist_settings" ADD CONSTRAINT "waitlist_settings_opens_after_close" CHECK ("waitlist_settings"."opens_at" is null or ("waitlist_settings"."closes_at" is not null and "waitlist_settings"."opens_at" >= "waitlist_settings"."closes_at"));--> statement-breakpoint
INSERT INTO "waitlist_settings" ("id", "closes_at") VALUES ('waitlist', '2027-01-15 23:59:00+07')
ON CONFLICT ("id") DO UPDATE SET "closes_at" = EXCLUDED."closes_at", "updated_at" = now() WHERE "waitlist_settings"."closes_at" IS NULL;
