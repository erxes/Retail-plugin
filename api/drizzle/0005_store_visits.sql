CREATE TABLE "retail_store_visits" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"store_id" text NOT NULL,
	"assigned_to" text NOT NULL,
	"planned_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"checked_in_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_visit_checks" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"visit_id" text NOT NULL,
	"position" integer NOT NULL,
	"label" text NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"note" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_visit_checks" ADD CONSTRAINT "retail_visit_checks_visit_id_retail_store_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."retail_store_visits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "retail_store_visits_org_planned_idx" ON "retail_store_visits" USING btree ("org_id","planned_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "retail_store_visits_org_assigned_idx" ON "retail_store_visits" USING btree ("org_id","assigned_to","planned_at");--> statement-breakpoint
CREATE INDEX "retail_visit_checks_visit_idx" ON "retail_visit_checks" USING btree ("visit_id","position");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_store_visits');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_visit_checks');
