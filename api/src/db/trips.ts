import { bigint, date, index, integer, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { zones } from './b2b.ts';
import { orders } from './selling.ts';
import { id, table } from './table.ts';
import { vehicles } from './vehicles.ts';

export const TRIP_STATUSES = ['planned', 'loaded', 'done'] as const;

/** A trip still out: planned at the warehouse, or loaded and on the road. */
export const TRIP_OPEN = ['planned', 'loaded'] as const;

export const TRIP_NUMBER_KEY = 'retail_trips_org_number_key';

/** An order is on one trip: a trip is done only once each of its orders is delivered. */
export const TRIP_STOP_ORDER_KEY = 'retail_trip_stops_org_order_key';

export const trips = table(
  'trips',
  {
    id: id(),
    orgId: text().notNull(),
    number: text().notNull(),
    branchId: text().notNull(),
    vehicleId: text()
      .notNull()
      .references(() => vehicles.id, { onDelete: 'restrict' }),
    driverId: text(),
    zoneId: text().references(() => zones.id, { onDelete: 'set null' }),
    date: date({ mode: 'string' }).notNull(),
    status: text({ enum: TRIP_STATUSES }).notNull().default('planned'),
    loadedAt: timestamp({ withTimezone: true }),
    doneAt: timestamp({ withTimezone: true }),
    createdBy: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex(TRIP_NUMBER_KEY).on(t.orgId, t.number),
    index('retail_trips_org_branch_date_idx').on(t.orgId, t.branchId, t.date),
    index('retail_trips_org_vehicle_date_idx').on(t.orgId, t.vehicleId, t.date),
    index('retail_trips_org_driver_date_idx').on(t.orgId, t.driverId, t.date),
  ],
);

export const tripStops = table(
  'trip_stops',
  {
    id: id(),
    orgId: text().notNull(),
    tripId: text()
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    orderId: text()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    deliveredAt: timestamp({ withTimezone: true }),
    collected: bigint({ mode: 'number' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex(TRIP_STOP_ORDER_KEY).on(t.orgId, t.orderId),
    index('retail_trip_stops_org_trip_idx').on(t.orgId, t.tripId, t.position),
  ],
);
