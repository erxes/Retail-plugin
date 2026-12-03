CREATE TABLE "retail_b2b_stores" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"company_id" text NOT NULL,
	"register_number" text DEFAULT '' NOT NULL,
	"zone_id" text,
	"address" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"requested_credit_limit" numeric(18, 2) DEFAULT 0 NOT NULL,
	"credit_limit" numeric(18, 2) DEFAULT 0 NOT NULL,
	"credit_days" integer DEFAULT 0 NOT NULL,
	"alcohol_licensed" boolean DEFAULT false NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"require_two_party_receipt" boolean DEFAULT true NOT NULL,
	"block_overdue_credit" boolean DEFAULT true NOT NULL,
	"credit_audit_mode" boolean DEFAULT false NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_zones" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"branch_id" text,
	"vehicle" text DEFAULT '' NOT NULL,
	"plate" text DEFAULT '' NOT NULL,
	"manager_id" text,
	"driver_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_b2b_stores" ADD CONSTRAINT "retail_b2b_stores_zone_id_retail_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."retail_zones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_b2b_stores_org_company_key" ON "retail_b2b_stores" USING btree ("org_id","company_id");--> statement-breakpoint
CREATE INDEX "retail_b2b_stores_org_created_idx" ON "retail_b2b_stores" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "retail_b2b_stores_org_zone_idx" ON "retail_b2b_stores" USING btree ("org_id","zone_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_settings_org_key" ON "retail_settings" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_zones_org_code_key" ON "retail_zones" USING btree ("org_id","code");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_zones');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_b2b_stores');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_settings');
