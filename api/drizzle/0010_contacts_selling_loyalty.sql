CREATE TABLE "retail_companies" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"primary_name" text NOT NULL,
	"register_number" text,
	"primary_phone" text,
	"primary_email" text,
	"avatar_url" text,
	"address" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_coupons" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"kind" text NOT NULL,
	"value" bigint NOT NULL,
	"min_total" bigint DEFAULT 0 NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"usage_limit" integer,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_customers" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"first_name" text NOT NULL,
	"middle_name" text,
	"last_name" text,
	"primary_phone" text,
	"primary_email" text,
	"avatar_url" text,
	"company_id" text,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_order_lines" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"order_id" text NOT NULL,
	"position" integer NOT NULL,
	"product_id" text NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"unit_price" bigint NOT NULL,
	"discount" bigint DEFAULT 0 NOT NULL,
	"amount" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_orders" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"number" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"branch_id" text NOT NULL,
	"customer_id" text,
	"company_id" text,
	"currency" text DEFAULT 'MNT' NOT NULL,
	"subtotal" bigint DEFAULT 0 NOT NULL,
	"coupon_id" text,
	"coupon_discount" bigint DEFAULT 0 NOT NULL,
	"points_spent" integer DEFAULT 0 NOT NULL,
	"points_discount" bigint DEFAULT 0 NOT NULL,
	"total" bigint DEFAULT 0 NOT NULL,
	"vat" bigint DEFAULT 0 NOT NULL,
	"cash_amount" bigint DEFAULT 0 NOT NULL,
	"card_amount" bigint DEFAULT 0 NOT NULL,
	"mobile_amount" bigint DEFAULT 0 NOT NULL,
	"credit_amount" bigint DEFAULT 0 NOT NULL,
	"voucher_id" text,
	"voucher_amount" bigint DEFAULT 0 NOT NULL,
	"bill_type" text DEFAULT 'person' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text NOT NULL,
	"confirmed_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_point_moves" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"customer_id" text NOT NULL,
	"order_id" text,
	"reason" text NOT NULL,
	"points" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_price_list_items" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"price_list_id" text NOT NULL,
	"product_id" text NOT NULL,
	"min_quantity" numeric(18, 3) DEFAULT 1 NOT NULL,
	"price" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_price_lists" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"branch_id" text,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_vouchers" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"code" text NOT NULL,
	"amount" bigint NOT NULL,
	"customer_id" text,
	"expires_at" timestamp with time zone,
	"status" text DEFAULT 'issued' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_settings" ADD COLUMN "spend_per_point" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "retail_settings" ADD COLUMN "point_value" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "retail_customers" ADD CONSTRAINT "retail_customers_company_id_retail_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."retail_companies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_order_lines" ADD CONSTRAINT "retail_order_lines_order_id_retail_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."retail_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_order_lines" ADD CONSTRAINT "retail_order_lines_product_id_retail_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."retail_products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD CONSTRAINT "retail_orders_customer_id_retail_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."retail_customers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD CONSTRAINT "retail_orders_company_id_retail_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."retail_companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD CONSTRAINT "retail_orders_coupon_id_retail_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."retail_coupons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD CONSTRAINT "retail_orders_voucher_id_retail_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."retail_vouchers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_point_moves" ADD CONSTRAINT "retail_point_moves_customer_id_retail_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."retail_customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_price_list_items" ADD CONSTRAINT "retail_price_list_items_price_list_id_retail_price_lists_id_fk" FOREIGN KEY ("price_list_id") REFERENCES "public"."retail_price_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_price_list_items" ADD CONSTRAINT "retail_price_list_items_product_id_retail_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."retail_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_vouchers" ADD CONSTRAINT "retail_vouchers_customer_id_retail_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."retail_customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "retail_companies_org_created_idx" ON "retail_companies" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "retail_companies_org_register_key" ON "retail_companies" USING btree ("org_id","register_number") WHERE "retail_companies"."register_number" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_coupons_org_code_key" ON "retail_coupons" USING btree ("org_id","code");--> statement-breakpoint
CREATE INDEX "retail_coupons_org_created_idx" ON "retail_coupons" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "retail_customers_org_created_idx" ON "retail_customers" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "retail_customers_org_phone_key" ON "retail_customers" USING btree ("org_id","primary_phone") WHERE "retail_customers"."primary_phone" is not null;--> statement-breakpoint
CREATE INDEX "retail_customers_org_company_idx" ON "retail_customers" USING btree ("org_id","company_id");--> statement-breakpoint
CREATE INDEX "retail_order_lines_order_idx" ON "retail_order_lines" USING btree ("order_id","position");--> statement-breakpoint
CREATE INDEX "retail_order_lines_org_product_idx" ON "retail_order_lines" USING btree ("org_id","product_id");--> statement-breakpoint
CREATE INDEX "retail_orders_org_created_idx" ON "retail_orders" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "retail_orders_org_number_key" ON "retail_orders" USING btree ("org_id","number");--> statement-breakpoint
CREATE INDEX "retail_orders_org_paid_idx" ON "retail_orders" USING btree ("org_id","paid_at");--> statement-breakpoint
CREATE INDEX "retail_orders_org_customer_idx" ON "retail_orders" USING btree ("org_id","customer_id");--> statement-breakpoint
CREATE INDEX "retail_orders_org_company_idx" ON "retail_orders" USING btree ("org_id","company_id");--> statement-breakpoint
CREATE INDEX "retail_point_moves_org_customer_idx" ON "retail_point_moves" USING btree ("org_id","customer_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "retail_point_moves_order_idx" ON "retail_point_moves" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_price_list_items_list_product_quantity_key" ON "retail_price_list_items" USING btree ("price_list_id","product_id","min_quantity");--> statement-breakpoint
CREATE INDEX "retail_price_list_items_org_product_idx" ON "retail_price_list_items" USING btree ("org_id","product_id");--> statement-breakpoint
CREATE INDEX "retail_price_lists_org_created_idx" ON "retail_price_lists" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "retail_vouchers_org_code_key" ON "retail_vouchers" USING btree ("org_id","code");--> statement-breakpoint
CREATE INDEX "retail_vouchers_org_created_idx" ON "retail_vouchers" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_companies');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_customers');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_orders');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_order_lines');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_price_lists');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_price_list_items');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_coupons');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_vouchers');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_point_moves');
