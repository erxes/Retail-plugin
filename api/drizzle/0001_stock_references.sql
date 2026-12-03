ALTER TABLE "retail_stock_documents" ADD COLUMN "reference_type" text;--> statement-breakpoint
ALTER TABLE "retail_stock_documents" ADD COLUMN "reference_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_stock_documents_org_reference_key" ON "retail_stock_documents" USING btree ("org_id","reference_type","reference_id","kind");