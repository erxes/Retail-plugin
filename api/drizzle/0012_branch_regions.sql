CREATE TABLE "retail_branch_regions" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"branch_id" text NOT NULL,
	"aimag" text NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "retail_branch_regions_org_branch_key" ON "retail_branch_regions" USING btree ("org_id","branch_id");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_branch_regions');
