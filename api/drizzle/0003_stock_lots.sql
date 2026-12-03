DROP INDEX "retail_stock_lines_document_product_key";--> statement-breakpoint
ALTER TABLE "retail_stock_lines" ADD COLUMN "lot_number" text;--> statement-breakpoint
ALTER TABLE "retail_stock_lines" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retail_stock_moves" ADD COLUMN "lot_number" text;--> statement-breakpoint
ALTER TABLE "retail_stock_moves" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retail_stock_lines" ADD CONSTRAINT "retail_stock_lines_document_product_lot_key" UNIQUE NULLS NOT DISTINCT("document_id","product_id","lot_number");