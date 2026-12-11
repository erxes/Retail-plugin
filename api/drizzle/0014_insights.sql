CREATE TABLE "retail_insight_dismissals" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"user_id" text NOT NULL,
	"key" text NOT NULL,
	"until" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "retail_insight_dismissals_org_user_key_key" ON "retail_insight_dismissals" USING btree ("org_id","user_id","key");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_insight_dismissals');
