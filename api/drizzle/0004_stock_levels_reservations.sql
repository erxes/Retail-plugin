CREATE TABLE "retail_stock_levels" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"product_id" text NOT NULL,
	"branch_id" text NOT NULL,
	"min_quantity" numeric(18, 3) NOT NULL,
	"max_quantity" numeric(18, 3) NOT NULL,
	"supplier_id" text,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_stock_reservations" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"reference_type" text NOT NULL,
	"reference_id" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"branch_id" text NOT NULL,
	"product_id" text NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "retail_stock_levels_org_product_branch_key" ON "retail_stock_levels" USING btree ("org_id","product_id","branch_id");--> statement-breakpoint
CREATE INDEX "retail_stock_reservations_org_reference_idx" ON "retail_stock_reservations" USING btree ("org_id","reference_type","reference_id");--> statement-breakpoint
CREATE INDEX "retail_stock_reservations_org_product_branch_idx" ON "retail_stock_reservations" USING btree ("org_id","product_id","branch_id");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_stock_levels');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_stock_reservations');
