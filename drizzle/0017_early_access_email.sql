CREATE TYPE "public"."early_access_recipient_status" AS ENUM('queued', 'sending', 'sent', 'refused');--> statement-breakpoint
CREATE TABLE "early_access_email" (
	"id" text PRIMARY KEY NOT NULL,
	"shop_url" text NOT NULL,
	"shop_password" text,
	"include_samplers" boolean DEFAULT false NOT NULL,
	"tested_at" timestamp with time zone,
	"tested_opens_at" timestamp with time zone,
	"tested_to" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "early_access_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"first_name" text,
	"shopify_customer_id" text NOT NULL,
	"is_sampler" boolean DEFAULT false NOT NULL,
	"status" "early_access_recipient_status" DEFAULT 'queued' NOT NULL,
	"attempt" integer DEFAULT 1 NOT NULL,
	"attempt_started_at" timestamp with time zone,
	"claimed_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"resend_id" text,
	"error" text,
	"unsubscribe_token" text NOT NULL,
	"unsubscribed_at" timestamp with time zone,
	"shopify_unsubscribed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "early_access_recipients_email_unique" UNIQUE("email"),
	CONSTRAINT "early_access_recipients_unsubscribe_token_unique" UNIQUE("unsubscribe_token")
);
--> statement-breakpoint
CREATE INDEX "early_access_recipients_status" ON "early_access_recipients" USING btree ("status");