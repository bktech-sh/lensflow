CREATE TYPE "public"."studio_plan" AS ENUM('free', 'pro', 'unlimited');--> statement-breakpoint
ALTER TABLE "studios" ADD COLUMN "plan" "studio_plan" DEFAULT 'free' NOT NULL;