CREATE TABLE "retail_purchase_order_lines" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"order_id" text NOT NULL,
	"position" integer NOT NULL,
	"product_id" text NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"unit_cost" numeric(18, 2) DEFAULT 0 NOT NULL,
	"received_quantity" numeric(18, 3) DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_purchase_orders" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"number" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"supplier_id" text NOT NULL,
	"branch_id" text NOT NULL,
	"expected_at" timestamp with time zone,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text NOT NULL,
	"ordered_by" text,
	"ordered_at" timestamp with time zone,
	"received_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "retail_stock_documents_org_reference_key";--> statement-breakpoint
ALTER TABLE "retail_purchase_order_lines" ADD CONSTRAINT "retail_purchase_order_lines_order_id_retail_purchase_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."retail_purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_purchase_order_lines_order_product_key" ON "retail_purchase_order_lines" USING btree ("order_id","product_id");--> statement-breakpoint
CREATE INDEX "retail_purchase_orders_org_created_idx" ON "retail_purchase_orders" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "retail_purchase_orders_org_number_key" ON "retail_purchase_orders" USING btree ("org_id","number");--> statement-breakpoint
CREATE INDEX "retail_stock_documents_org_reference_idx" ON "retail_stock_documents" USING btree ("org_id","reference_type","reference_id");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_purchase_orders');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_purchase_order_lines');
