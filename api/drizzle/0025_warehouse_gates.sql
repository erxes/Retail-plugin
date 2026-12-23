CREATE TABLE "retail_gates" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"warehouse_branch_id" text NOT NULL,
	"name" text NOT NULL,
	"code" text,
	"keeper_id" text,
	"position" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_order_payments" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"order_id" text NOT NULL,
	"method" text NOT NULL,
	"type" text,
	"title" text DEFAULT '' NOT NULL,
	"amount" bigint NOT NULL,
	"status" text NOT NULL,
	"reference" text,
	"trip_id" text,
	"confirmed_by" text,
	"confirmed_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_trip_handovers" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"trip_id" text NOT NULL,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"client_key" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "retail_trip_stops_org_order_key";--> statement-breakpoint
ALTER TABLE "retail_pick_lists" ALTER COLUMN "gate_branch_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "retail_product_places" ALTER COLUMN "gate_branch_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "retail_credit_moves" ADD COLUMN "payment_id" text;--> statement-breakpoint
ALTER TABLE "retail_order_lines" ADD COLUMN "received_quantity" numeric(18, 3);--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "department_id" text;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "to_department_id" text;--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "delivered_by" text;--> statement-breakpoint
ALTER TABLE "retail_pick_lists" ADD COLUMN "gate_id" text;--> statement-breakpoint
ALTER TABLE "retail_places" ADD COLUMN "department_id" text;--> statement-breakpoint
ALTER TABLE "retail_places" ADD COLUMN "payment_types" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "retail_product_places" ADD COLUMN "gate_id" text;--> statement-breakpoint
ALTER TABLE "retail_return_lines" ADD COLUMN "restocked" numeric(18, 3);--> statement-breakpoint
ALTER TABLE "retail_return_lines" ADD COLUMN "damaged" numeric(18, 3);--> statement-breakpoint
ALTER TABLE "retail_return_lines" ADD COLUMN "missing" numeric(18, 3);--> statement-breakpoint
ALTER TABLE "retail_returns" ADD COLUMN "checked_by" text;--> statement-breakpoint
ALTER TABLE "retail_returns" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retail_stock_documents" ADD COLUMN "department_id" text;--> statement-breakpoint
ALTER TABLE "retail_stock_documents" ADD COLUMN "to_department_id" text;--> statement-breakpoint
ALTER TABLE "retail_trip_stops" ADD COLUMN "failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retail_trip_stops" ADD COLUMN "fail_reason" text;--> statement-breakpoint
ALTER TABLE "retail_trip_stops" ADD COLUMN "fail_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "retail_trip_stops" ADD COLUMN "back_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retail_trip_stops" ADD COLUMN "back_by" text;--> statement-breakpoint
ALTER TABLE "retail_trips" ADD COLUMN "settled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retail_trips" ADD COLUMN "settled_by" text;--> statement-breakpoint
ALTER TABLE "retail_order_payments" ADD CONSTRAINT "retail_order_payments_order_id_retail_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."retail_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_order_payments" ADD CONSTRAINT "retail_order_payments_trip_id_retail_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."retail_trips"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_trip_handovers" ADD CONSTRAINT "retail_trip_handovers_trip_id_retail_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."retail_trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_gates_org_warehouse_name_key" ON "retail_gates" USING btree ("org_id","warehouse_branch_id","name");--> statement-breakpoint
CREATE INDEX "retail_gates_org_keeper_idx" ON "retail_gates" USING btree ("org_id","keeper_id");--> statement-breakpoint
CREATE INDEX "retail_order_payments_org_order_idx" ON "retail_order_payments" USING btree ("org_id","order_id");--> statement-breakpoint
CREATE INDEX "retail_order_payments_org_trip_idx" ON "retail_order_payments" USING btree ("org_id","trip_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_order_payments_org_type_reference_key" ON "retail_order_payments" USING btree ("org_id","type","reference") WHERE reference is not null;--> statement-breakpoint
CREATE INDEX "retail_trip_handovers_org_trip_idx" ON "retail_trip_handovers" USING btree ("org_id","trip_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_trip_handovers_org_creator_client_key" ON "retail_trip_handovers" USING btree ("org_id","created_by","client_key");--> statement-breakpoint
ALTER TABLE "retail_pick_lists" ADD CONSTRAINT "retail_pick_lists_gate_id_retail_gates_id_fk" FOREIGN KEY ("gate_id") REFERENCES "public"."retail_gates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_product_places" ADD CONSTRAINT "retail_product_places_gate_id_retail_gates_id_fk" FOREIGN KEY ("gate_id") REFERENCES "public"."retail_gates"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_credit_moves_org_payment_key" ON "retail_credit_moves" USING btree ("org_id","payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_pick_lists_order_gate_id_key" ON "retail_pick_lists" USING btree ("order_id",coalesce(gate_id, '')) WHERE gate_branch_id is null;--> statement-breakpoint
CREATE INDEX "retail_pick_lists_org_gate_id_idx" ON "retail_pick_lists" USING btree ("org_id","gate_id","status");--> statement-breakpoint
CREATE INDEX "retail_product_places_org_gate_id_idx" ON "retail_product_places" USING btree ("org_id","gate_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_trip_stops_org_order_key" ON "retail_trip_stops" USING btree ("org_id","order_id") WHERE failed_at is null;--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_gates');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_order_payments');
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_trip_handovers');
