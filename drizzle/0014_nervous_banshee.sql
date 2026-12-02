CREATE TYPE "public"."sample_payment_provider" AS ENUM('midtrans', 'xendit');--> statement-breakpoint
ALTER TYPE "public"."sample_payment_method" ADD VALUE 'xendit';--> statement-breakpoint
ALTER TYPE "public"."webhook_provider" ADD VALUE 'xendit';--> statement-breakpoint
ALTER TABLE "sample_payments" ALTER COLUMN "snap_token" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "sample_payments" ADD COLUMN "provider" "sample_payment_provider" DEFAULT 'midtrans' NOT NULL;--> statement-breakpoint
ALTER TABLE "sample_payments" ADD COLUMN "xendit_session_id" text;--> statement-breakpoint
ALTER TABLE "sample_payments" ADD CONSTRAINT "sample_payments_xendit_session_id_unique" UNIQUE("xendit_session_id");