CREATE TABLE "retail_purchase_rejections" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"order_id" text NOT NULL,
	"product_id" text NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"reason" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"rejected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_purchase_rejections" ADD CONSTRAINT "retail_purchase_rejections_order_id_retail_purchase_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."retail_purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "retail_purchase_rejections_org_order_idx" ON "retail_purchase_rejections" USING btree ("org_id","order_id","rejected_at");--> statement-breakpoint
INSERT INTO "retail_purchase_rejections" ("id", "org_id", "order_id", "product_id", "quantity", "reason", "rejected_at", "created_by")
SELECT gen_random_uuid()::text, line.org_id, line.order_id, line.product_id, line.rejected_quantity, coalesce(line.reject_reason, 'other'), purchase.updated_at, purchase.created_by
FROM "retail_purchase_order_lines" line
JOIN "retail_purchase_orders" purchase ON purchase.id = line.order_id
WHERE line.rejected_quantity > 0;--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_purchase_rejections');
