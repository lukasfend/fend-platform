ALTER TABLE "invitation" ADD COLUMN "redeemed_at" timestamp with time zone;--> statement-breakpoint
UPDATE "invitation" SET "redeemed_at" = COALESCE("claimed_at", "created_at") WHERE "redeemed_by_id" IS NOT NULL;
