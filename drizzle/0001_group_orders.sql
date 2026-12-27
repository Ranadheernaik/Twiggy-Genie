ALTER TABLE "cart_items" ADD COLUMN "added_by" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "carts" ADD COLUMN "share_id" text;--> statement-breakpoint
ALTER TABLE "carts" ADD COLUMN "shared_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "carts" ADD CONSTRAINT "carts_share_id_unique" UNIQUE("share_id");