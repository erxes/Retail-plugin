CREATE TABLE "retail_credit_moves" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"company_id" text NOT NULL,
	"reason" text NOT NULL,
	"amount" bigint NOT NULL,
	"order_id" text,
	"due_at" timestamp with time zone,
	"method" text,
	"note" text DEFAULT '' NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_credit_moves" ADD CONSTRAINT "retail_credit_moves_company_id_retail_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."retail_companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "retail_credit_moves_org_company_idx" ON "retail_credit_moves" USING btree ("org_id","company_id","occurred_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "retail_credit_moves_org_occurred_idx" ON "retail_credit_moves" USING btree ("org_id","occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "retail_credit_moves_org_order_key" ON "retail_credit_moves" USING btree ("org_id","order_id");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_credit_moves');
