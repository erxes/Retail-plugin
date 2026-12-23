CREATE TABLE "retail_notes" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"kind" text NOT NULL,
	"branch_id" text NOT NULL,
	"order_id" text,
	"company_id" text,
	"text" text NOT NULL,
	"client_key" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answer" text DEFAULT '' NOT NULL,
	"answered_by" text,
	"answered_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "retail_stock_documents" ADD COLUMN "supplier_id" text;--> statement-breakpoint
ALTER TABLE "retail_notes" ADD CONSTRAINT "retail_notes_order_id_retail_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."retail_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_notes" ADD CONSTRAINT "retail_notes_company_id_retail_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."retail_companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "retail_notes_org_branch_answered_idx" ON "retail_notes" USING btree ("org_id","branch_id","answered_at");--> statement-breakpoint
CREATE INDEX "retail_notes_org_order_idx" ON "retail_notes" USING btree ("org_id","order_id");--> statement-breakpoint
CREATE INDEX "retail_notes_org_company_idx" ON "retail_notes" USING btree ("org_id","company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_notes_org_creator_client_key" ON "retail_notes" USING btree ("org_id","created_by","client_key");--> statement-breakpoint
ALTER TABLE "retail_stock_documents" ADD CONSTRAINT "retail_stock_documents_supplier_id_retail_companies_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."retail_companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "retail_stock_documents_org_supplier_idx" ON "retail_stock_documents" USING btree ("org_id","supplier_id");
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_notes');
