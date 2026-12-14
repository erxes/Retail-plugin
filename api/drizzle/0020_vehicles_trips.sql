CREATE TABLE "retail_trip_stops" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"trip_id" text NOT NULL,
	"order_id" text NOT NULL,
	"position" integer NOT NULL,
	"delivered_at" timestamp with time zone,
	"collected" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_trips" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"number" text NOT NULL,
	"branch_id" text NOT NULL,
	"vehicle_id" text NOT NULL,
	"driver_id" text,
	"zone_id" text,
	"date" date NOT NULL,
	"status" text DEFAULT 'planned' NOT NULL,
	"loaded_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retail_vehicles" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"plate" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"capacity_kg" integer NOT NULL,
	"driver_id" text,
	"branch_id" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retail_orders" ADD COLUMN "client_key" text;--> statement-breakpoint
ALTER TABLE "retail_zones" ADD COLUMN "vehicle_id" text;--> statement-breakpoint
ALTER TABLE "retail_trip_stops" ADD CONSTRAINT "retail_trip_stops_trip_id_retail_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."retail_trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_trip_stops" ADD CONSTRAINT "retail_trip_stops_order_id_retail_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."retail_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_trips" ADD CONSTRAINT "retail_trips_vehicle_id_retail_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."retail_vehicles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retail_trips" ADD CONSTRAINT "retail_trips_zone_id_retail_zones_id_fk" FOREIGN KEY ("zone_id") REFERENCES "public"."retail_zones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_trip_stops_org_order_key" ON "retail_trip_stops" USING btree ("org_id","order_id");--> statement-breakpoint
CREATE INDEX "retail_trip_stops_org_trip_idx" ON "retail_trip_stops" USING btree ("org_id","trip_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_trips_org_number_key" ON "retail_trips" USING btree ("org_id","number");--> statement-breakpoint
CREATE INDEX "retail_trips_org_branch_date_idx" ON "retail_trips" USING btree ("org_id","branch_id","date");--> statement-breakpoint
CREATE INDEX "retail_trips_org_vehicle_date_idx" ON "retail_trips" USING btree ("org_id","vehicle_id","date");--> statement-breakpoint
CREATE INDEX "retail_trips_org_driver_date_idx" ON "retail_trips" USING btree ("org_id","driver_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "retail_vehicles_org_plate_key" ON "retail_vehicles" USING btree ("org_id","plate");--> statement-breakpoint
CREATE INDEX "retail_vehicles_org_branch_idx" ON "retail_vehicles" USING btree ("org_id","branch_id");--> statement-breakpoint
ALTER TABLE "retail_zones" ADD CONSTRAINT "retail_zones_vehicle_id_retail_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."retail_vehicles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retail_orders_org_creator_client_key" ON "retail_orders" USING btree ("org_id","created_by","client_key");--> statement-breakpoint
ALTER TABLE "retail_zones" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
INSERT INTO "retail_vehicles" ("id", "org_id", "plate", "name", "capacity_kg", "driver_id", "branch_id", "created_by", "created_at")
SELECT DISTINCT ON (zone.org_id, upper(btrim(zone.plate))) gen_random_uuid()::text, zone.org_id, upper(btrim(zone.plate)), btrim(zone.vehicle), 0, zone.driver_id, zone.branch_id, 'migration', zone.created_at
FROM "retail_zones" zone
WHERE btrim(zone.plate) <> '' AND zone.branch_id IS NOT NULL
ORDER BY zone.org_id, upper(btrim(zone.plate)), zone.created_at;--> statement-breakpoint
UPDATE "retail_zones" zone SET "vehicle_id" = vehicle.id
FROM "retail_vehicles" vehicle
WHERE vehicle.org_id = zone.org_id AND vehicle.plate = upper(btrim(zone.plate));--> statement-breakpoint
ALTER TABLE "retail_zones" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "retail_zones" DROP COLUMN "vehicle";--> statement-breakpoint
ALTER TABLE "retail_zones" DROP COLUMN "plate";--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_vehicles');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_trips');--> statement-breakpoint
SELECT core_enable_tenant_rls('retail_trip_stops');
