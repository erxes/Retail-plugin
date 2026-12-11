CREATE TABLE "retail_product_categories" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"parent_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_products" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"barcode" text,
	"category_id" text,
	"unit" text DEFAULT 'pcs' NOT NULL,
	"price" bigint DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'MNT' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_product_categories" ADD CONSTRAINT "retail_product_categories_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."retail_product_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_products" ADD CONSTRAINT "retail_products_category_id_retail_product_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."retail_product_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_product_categories_org_code_key" ON "retail_product_categories" USING btree ("org_id","code");--> statement-breakpoint
CREATE INDEX "retail_products_org_created_idx" ON "retail_products" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "retail_products_org_code_key" ON "retail_products" USING btree ("org_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_products_org_barcode_key" ON "retail_products" USING btree ("org_id","barcode") WHERE "retail_products"."barcode" is not null;--> statement-breakpoint
CREATE INDEX "retail_products_org_category_idx" ON "retail_products" USING btree ("org_id","category_id");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_product_categories');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_products');
