CREATE TABLE "retail_pos" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"name" text NOT NULL,
	"branch_id" text NOT NULL,
	"admin_ids" text[] DEFAULT '{}' NOT NULL,
	"cashier_ids" text[] DEFAULT '{}' NOT NULL,
	"payment_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"gateway_ids" text[] DEFAULT '{}' NOT NULL,
	"allow_types" text[] DEFAULT '{"take"}' NOT NULL,
	"begin_number" text,
	"max_skip_number" integer,
	"ban_fractions" boolean DEFAULT false NOT NULL,
	"show_remainder" boolean DEFAULT true NOT NULL,
	"check_remainder" boolean DEFAULT false NOT NULL,
	"issue_ebarimt" boolean DEFAULT false NOT NULL,
	"ebarimt_id" text,
	"order_password" text,
	"cashier_discount_limit" integer DEFAULT 0 NOT NULL,
	"admin_discount_limit" integer DEFAULT 0 NOT NULL,
	"cashier_sees_report" boolean DEFAULT false NOT NULL,
	"last_synced_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_pos_covers" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"pos_id" text NOT NULL,
	"hub_id" text NOT NULL,
	"user_id" text,
	"status" text DEFAULT 'new' NOT NULL,
	"begin_at" timestamp with time zone,
	"end_at" timestamp with time zone,
	"description" text,
	"details" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sent_back_at" timestamp with time zone,
	"sent_back_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_pos_passwords" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"user_id" text NOT NULL,
	"password_hash" text NOT NULL,
	"updated_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_pos_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"pos_org_id" text NOT NULL,
	"pos_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "retail_pos_org_branch_key" ON "retail_pos" USING btree ("org_id","branch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_pos_covers_org_pos_hub_key" ON "retail_pos_covers" USING btree ("org_id","pos_id","hub_id");--> statement-breakpoint
CREATE INDEX "retail_pos_covers_org_end_idx" ON "retail_pos_covers" USING btree ("org_id","end_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "retail_pos_passwords_org_user_key" ON "retail_pos_passwords" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_pos_tokens_pos_key" ON "retail_pos_tokens" USING btree ("pos_org_id","pos_id");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_pos');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_pos_passwords');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_pos_covers');
