CREATE TABLE "retail_pos_devices" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"pos_id" text NOT NULL,
	"number" integer NOT NULL,
	"device_key" text NOT NULL,
	"platform" text NOT NULL,
	"model" text NOT NULL,
	"version" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"disconnected_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "retail_pos_setup_codes" (
	"code_hash" text PRIMARY KEY NOT NULL,
	"pos_org_id" text NOT NULL,
	"pos_id" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_by" text
);
--> statement-breakpoint
ALTER TABLE "retail_pos_covers" ADD COLUMN "device_id" text;--> statement-breakpoint
ALTER TABLE "retail_pos_devices" ADD CONSTRAINT "retail_pos_devices_pos_id_retail_pos_id_fk" FOREIGN KEY ("pos_id") REFERENCES "public"."retail_pos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_pos_setup_codes" ADD CONSTRAINT "retail_pos_setup_codes_pos_id_retail_pos_id_fk" FOREIGN KEY ("pos_id") REFERENCES "public"."retail_pos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_pos_devices_org_pos_number_key" ON "retail_pos_devices" USING btree ("org_id","pos_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_pos_devices_org_pos_device_key" ON "retail_pos_devices" USING btree ("org_id","pos_id","device_key");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_pos_devices_org_token_key" ON "retail_pos_devices" USING btree ("org_id","token_hash");
--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_pos_devices');
