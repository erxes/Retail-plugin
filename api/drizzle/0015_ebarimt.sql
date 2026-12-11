CREATE TABLE "retail_ebarimt_receipts" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"reference_type" text NOT NULL,
	"reference_id" text NOT NULL,
	"number" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"buyer_type" text,
	"customer_tin" text,
	"customer_name" text,
	"total_amount" bigint DEFAULT 0 NOT NULL,
	"total_vat" bigint DEFAULT 0 NOT NULL,
	"total_city_tax" bigint DEFAULT 0 NOT NULL,
	"bill_id" text,
	"bill_date" text,
	"lottery" text,
	"qr_data" text,
	"error" text,
	"request" jsonb,
	"response" jsonb,
	"ebarimt_id" text,
	"return_of_id" text,
	"replaces_id" text,
	"core_receipt_id" text,
	"inactive_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_settings" ADD COLUMN "ebarimt" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_ebarimt_receipts_org_key_key" ON "retail_ebarimt_receipts" USING btree ("org_id","key");--> statement-breakpoint
CREATE INDEX "retail_ebarimt_receipts_org_reference_idx" ON "retail_ebarimt_receipts" USING btree ("org_id","reference_type","reference_id");--> statement-breakpoint
CREATE INDEX "retail_ebarimt_receipts_org_created_idx" ON "retail_ebarimt_receipts" USING btree ("org_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_ebarimt_receipts');
