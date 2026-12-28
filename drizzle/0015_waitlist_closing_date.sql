CREATE TABLE "waitlist_settings" (
	"id" text PRIMARY KEY DEFAULT 'waitlist' NOT NULL,
	"closes_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waitlist_settings_one_row" CHECK ("waitlist_settings"."id" = 'waitlist')
);
