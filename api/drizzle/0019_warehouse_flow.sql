CREATE TABLE "retail_pick_lines" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"pick_list_id" text NOT NULL,
	"order_line_id" text NOT NULL,
	"position" integer NOT NULL,
	"product_id" text NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"picked_quantity" numeric(18, 3)
);
--> statement-breakpoint
CREATE TABLE "retail_pick_lists" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"order_id" text NOT NULL,
	"gate_branch_id" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"picker_id" text,
	"started_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"packages" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_places" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"branch_id" text NOT NULL,
	"kind" text NOT NULL,
	"parent_branch_id" text,
	"keeper_id" text,
	"position" integer DEFAULT 0 NOT NULL,
	"pos_enabled" boolean DEFAULT false NOT NULL,
	"portal_enabled" boolean DEFAULT false NOT NULL,
	"source_branch_id" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_product_places" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"warehouse_branch_id" text NOT NULL,
	"product_id" text NOT NULL,
	"gate_branch_id" text NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_reps" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"user_id" text NOT NULL,
	"branch_id" text NOT NULL,
	"zone_ids" text[] DEFAULT '{}' NOT NULL,
	"supplier_ids" text[] DEFAULT '{}' NOT NULL,
	"monthly_target" bigint DEFAULT 0 NOT NULL,
	"updated_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_order_lines" ADD COLUMN "requested_quantity" numeric(18, 3);--> statement-breakpoint
ALTER TABLE "retail_order_lines" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
UPDATE "retail_order_lines" SET "requested_quantity" = "quantity";--> statement-breakpoint
ALTER TABLE "retail_order_lines" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "retail_order_lines" ALTER COLUMN "requested_quantity" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "to_branch_id" text;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "zone_id" text;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "delivery_date" date;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "payment" text;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "accepted_by" text;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "ready_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "shipped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "delivered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retail_products" ADD COLUMN "weight_grams" integer;--> statement-breakpoint
ALTER TABLE "retail_products" ADD COLUMN "pack_size" integer;--> statement-breakpoint
ALTER TABLE "retail_products" ADD COLUMN "supplier_id" text;--> statement-breakpoint
ALTER TABLE "retail_products" ADD COLUMN "alcohol" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "retail_stock_levels" ADD COLUMN "source_branch_id" text;--> statement-breakpoint
ALTER TABLE "retail_zones" ADD COLUMN "delivery_days" integer[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "retail_pick_lines" ADD CONSTRAINT "retail_pick_lines_pick_list_id_retail_pick_lists_id_fk" FOREIGN KEY ("pick_list_id") REFERENCES "public"."retail_pick_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_pick_lines" ADD CONSTRAINT "retail_pick_lines_order_line_id_retail_order_lines_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."retail_order_lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_pick_lists" ADD CONSTRAINT "retail_pick_lists_order_id_retail_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."retail_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_product_places" ADD CONSTRAINT "retail_product_places_product_id_retail_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."retail_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_pick_lines_list_order_line_key" ON "retail_pick_lines" USING btree ("pick_list_id","order_line_id");--> statement-breakpoint
CREATE INDEX "retail_pick_lines_order_line_idx" ON "retail_pick_lines" USING btree ("order_line_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_pick_lists_order_gate_key" ON "retail_pick_lists" USING btree ("order_id","gate_branch_id");--> statement-breakpoint
CREATE INDEX "retail_pick_lists_org_gate_idx" ON "retail_pick_lists" USING btree ("org_id","gate_branch_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_places_org_branch_key" ON "retail_places" USING btree ("org_id","branch_id");--> statement-breakpoint
CREATE INDEX "retail_places_org_parent_idx" ON "retail_places" USING btree ("org_id","parent_branch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_product_places_org_warehouse_product_key" ON "retail_product_places" USING btree ("org_id","warehouse_branch_id","product_id");--> statement-breakpoint
CREATE INDEX "retail_product_places_org_gate_idx" ON "retail_product_places" USING btree ("org_id","gate_branch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_reps_org_user_key" ON "retail_reps" USING btree ("org_id","user_id");--> statement-breakpoint
ALTER TABLE "retail_orders" ADD CONSTRAINT "retail_orders_zone_id_retail_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."retail_zones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_products" ADD CONSTRAINT "retail_products_supplier_id_retail_companies_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."retail_companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "retail_orders_org_branch_status_idx" ON "retail_orders" USING btree ("org_id","branch_id","status");--> statement-breakpoint
CREATE INDEX "retail_products_org_supplier_idx" ON "retail_products" USING btree ("org_id","supplier_id");--> statement-breakpoint
ALTER TABLE "retail_orders" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
UPDATE "retail_orders" SET "status" = 'delivered', "accepted_at" = coalesce("confirmed_at", "paid_at"), "shipped_at" = "paid_at", "delivered_at" = "paid_at" WHERE "status" = 'paid';--> statement-breakpoint
UPDATE "retail_orders" SET "status" = 'shipped', "accepted_at" = "confirmed_at", "shipped_at" = "confirmed_at" WHERE "status" = 'confirmed';--> statement-breakpoint
ALTER TABLE "retail_orders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "retail_b2b_stores" ALTER COLUMN "requested_credit_limit" SET DATA TYPE bigint USING round("requested_credit_limit" * 100);--> statement-breakpoint
ALTER TABLE "retail_b2b_stores" ALTER COLUMN "credit_limit" SET DATA TYPE bigint USING round("credit_limit" * 100);--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_places');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_product_places');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_pick_lists');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_pick_lines');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_reps');
