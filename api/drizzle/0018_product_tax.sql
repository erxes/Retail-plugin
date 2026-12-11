ALTER TABLE "retail_products" ADD COLUMN "classification_code" text;--> statement-breakpoint
ALTER TABLE "retail_products" ADD COLUMN "city_tax" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "retail_products" SET "city_tax" = true;
