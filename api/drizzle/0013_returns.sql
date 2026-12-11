CREATE TABLE "retail_return_lines" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"return_id" text NOT NULL,
	"position" integer NOT NULL,
	"order_line_id" text NOT NULL,
	"product_id" text NOT NULL,
	"quantity" numeric(18, 3) NOT NULL,
	"reason" text NOT NULL,
	"restock" boolean NOT NULL,
	"amount" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_returns" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"number" text NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"order_id" text NOT NULL,
	"refund_method" text NOT NULL,
	"points_taken" integer DEFAULT 0 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"reject_note" text DEFAULT '' NOT NULL,
	"created_by" text NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"received_by" text,
	"received_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_credit_moves" ADD COLUMN "return_id" text;--> statement-breakpoint
ALTER TABLE "retail_point_moves" ADD COLUMN "return_id" text;--> statement-breakpoint
ALTER TABLE "retail_return_lines" ADD CONSTRAINT "retail_return_lines_return_id_retail_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "public"."retail_returns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_return_lines" ADD CONSTRAINT "retail_return_lines_order_line_id_retail_order_lines_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."retail_order_lines"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_returns" ADD CONSTRAINT "retail_returns_order_id_retail_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."retail_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_return_lines_return_order_line_key" ON "retail_return_lines" USING btree ("return_id","order_line_id");--> statement-breakpoint
CREATE INDEX "retail_return_lines_org_order_line_idx" ON "retail_return_lines" USING btree ("org_id","order_line_id");--> statement-breakpoint
CREATE INDEX "retail_returns_org_created_idx" ON "retail_returns" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "retail_returns_org_number_key" ON "retail_returns" USING btree ("org_id","number");--> statement-breakpoint
CREATE INDEX "retail_returns_org_order_idx" ON "retail_returns" USING btree ("org_id","order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_credit_moves_org_return_key" ON "retail_credit_moves" USING btree ("org_id","return_id");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_returns');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_return_lines');
