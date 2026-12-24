CREATE TABLE "retail_pos_holds" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"pos_id" text NOT NULL,
	"client_key" text NOT NULL,
	"coupon_id" text,
	"voucher_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_pos_holds" ADD CONSTRAINT "retail_pos_holds_pos_id_retail_pos_id_fk" FOREIGN KEY ("pos_id") REFERENCES "public"."retail_pos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_pos_holds" ADD CONSTRAINT "retail_pos_holds_coupon_id_retail_coupons_id_fk" FOREIGN KEY ("coupon_id") REFERENCES "public"."retail_coupons"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_pos_holds" ADD CONSTRAINT "retail_pos_holds_voucher_id_retail_vouchers_id_fk" FOREIGN KEY ("voucher_id") REFERENCES "public"."retail_vouchers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_pos_holds_org_client_key" ON "retail_pos_holds" USING btree ("org_id","client_key");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_pos_holds_org_voucher_key" ON "retail_pos_holds" USING btree ("org_id","voucher_id");--> statement-breakpoint
CREATE INDEX "retail_pos_holds_org_coupon_idx" ON "retail_pos_holds" USING btree ("org_id","coupon_id");--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_pos_holds');
