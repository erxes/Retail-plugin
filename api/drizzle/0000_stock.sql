CREATE TABLE "retail_document_counters" (
	"org_id" text NOT NULL,
	"kind" text NOT NULL,
	"last" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "retail_document_counters_pkey" PRIMARY KEY("org_id","kind")
);
--> statement-breakpoint
CREATE TABLE "retail_stock_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"number" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"branch_id" text NOT NULL,
	"to_branch_id" text,
	"document_date" timestamp with time zone DEFAULT now() NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text NOT NULL,
	"posted_by" text,
	"posted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_stock_lines" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"document_id" text NOT NULL,
	"position" integer NOT NULL,
	"product_id" text NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"unit_cost" numeric(18, 2) DEFAULT 0 NOT NULL,
	"system_quantity" numeric(18, 3)
);
--> statement-breakpoint
CREATE TABLE "retail_stock_moves" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"document_id" text NOT NULL,
	"product_id" text NOT NULL,
	"branch_id" text NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"unit_cost" numeric(18, 2) DEFAULT 0 NOT NULL,
	"moved_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_stock_lines" ADD CONSTRAINT "retail_stock_lines_document_id_retail_stock_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."retail_stock_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_stock_moves" ADD CONSTRAINT "retail_stock_moves_document_id_retail_stock_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."retail_stock_documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "retail_stock_documents_org_created_idx" ON "retail_stock_documents" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "retail_stock_documents_org_number_key" ON "retail_stock_documents" USING btree ("org_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_stock_lines_document_product_key" ON "retail_stock_lines" USING btree ("document_id","product_id");--> statement-breakpoint
CREATE INDEX "retail_stock_moves_org_product_branch_idx" ON "retail_stock_moves" USING btree ("org_id","product_id","branch_id");--> statement-breakpoint
CREATE INDEX "retail_stock_moves_org_moved_idx" ON "retail_stock_moves" USING btree ("org_id","moved_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "retail_stock_moves_document_idx" ON "retail_stock_moves" USING btree ("document_id");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_stock_documents');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_stock_lines');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_stock_moves');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_document_counters');