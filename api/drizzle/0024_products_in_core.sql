CREATE TABLE "retail_product_terms" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"product_id" text NOT NULL,
	"supplier_id" text,
	"alcohol" boolean DEFAULT false NOT NULL,
	"city_tax" boolean DEFAULT false NOT NULL,
	"classification_code" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_order_lines" DROP CONSTRAINT "retail_order_lines_product_id_retail_products_id_fk";
--> statement-breakpoint
ALTER TABLE "retail_price_list_items" DROP CONSTRAINT "retail_price_list_items_product_id_retail_products_id_fk";
--> statement-breakpoint
ALTER TABLE "retail_product_places" DROP CONSTRAINT "retail_product_places_product_id_retail_products_id_fk";
--> statement-breakpoint
ALTER TABLE "retail_order_lines" ADD COLUMN "name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "retail_order_lines" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "retail_order_lines" ADD COLUMN "barcode" text;--> statement-breakpoint
ALTER TABLE "retail_order_lines" ADD COLUMN "unit" text DEFAULT 'pcs' NOT NULL;--> statement-breakpoint
ALTER TABLE "retail_order_lines" ADD COLUMN "pack_size" integer;--> statement-breakpoint
ALTER TABLE "retail_order_lines" ADD COLUMN "weight_grams" integer;--> statement-breakpoint
ALTER TABLE "retail_product_terms" ADD CONSTRAINT "retail_product_terms_supplier_id_retail_companies_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."retail_companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_product_terms_org_product_key" ON "retail_product_terms" USING btree ("org_id","product_id");--> statement-breakpoint
CREATE INDEX "retail_product_terms_org_supplier_idx" ON "retail_product_terms" USING btree ("org_id","supplier_id");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_product_terms');
