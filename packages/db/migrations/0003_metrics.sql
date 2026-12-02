CREATE TYPE "public"."device_kind" AS ENUM('desktop', 'mobile', 'tablet');--> statement-breakpoint
CREATE TYPE "public"."web_vital_metric" AS ENUM('LCP', 'INP', 'CLS', 'TTFB');--> statement-breakpoint
CREATE TABLE "error_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"path" text NOT NULL,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"digest" text
);
--> statement-breakpoint
CREATE TABLE "meta" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "page_view_daily" (
	"day" date NOT NULL,
	"path" text NOT NULL,
	"referrer_host" text DEFAULT '' NOT NULL,
	"device" "device_kind" NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "page_view_daily_day_path_referrer_host_device_pk" PRIMARY KEY("day","path","referrer_host","device")
);
--> statement-breakpoint
CREATE TABLE "web_vital_daily" (
	"day" date NOT NULL,
	"path" text NOT NULL,
	"metric" "web_vital_metric" NOT NULL,
	"samples" integer DEFAULT 0 NOT NULL,
	"sum" double precision DEFAULT 0 NOT NULL,
	"p75_bucket" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "web_vital_daily_day_path_metric_pk" PRIMARY KEY("day","path","metric")
);
--> statement-breakpoint
CREATE INDEX "error_event_at_idx" ON "error_event" USING btree ("at");