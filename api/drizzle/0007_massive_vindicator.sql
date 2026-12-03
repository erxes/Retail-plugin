CREATE TABLE "retail_b2b_access" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"portal_id" text NOT NULL,
	"store_id" text NOT NULL,
	"customer_id" text NOT NULL,
	"role" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_b2b_portals" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "retail_b2b_access_org_portal_store_customer_key" ON "retail_b2b_access" USING btree ("org_id","portal_id","store_id","customer_id");--> statement-breakpoint
CREATE INDEX "retail_b2b_access_org_portal_customer_idx" ON "retail_b2b_access" USING btree ("org_id","portal_id","customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_b2b_portals_org_id_key" ON "retail_b2b_portals" USING btree ("org_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_b2b_stores_org_id_key" ON "retail_b2b_stores" USING btree ("org_id","id");
--> statement-breakpoint
ALTER TABLE "retail_b2b_access" ADD CONSTRAINT "retail_b2b_access_portal_fk" FOREIGN KEY ("org_id","portal_id") REFERENCES "public"."retail_b2b_portals"("org_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "retail_b2b_access" ADD CONSTRAINT "retail_b2b_access_store_fk" FOREIGN KEY ("org_id","store_id") REFERENCES "public"."retail_b2b_stores"("org_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_b2b_portals');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_b2b_access');
