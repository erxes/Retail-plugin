import { and, asc, eq, gte, lt, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { b2bStores, storeVisits, zones } from '#/db/schema.ts';
import type { Period } from '#/modules/stock/flows.ts';

export const visitsIn = async (tx: Tx, period: Period) => {
  const [row] = await tx
    .select({
      planned: sql`count(*)`.mapWith(Number),
      done: sql`count(*) filter (where ${storeVisits.status} = 'done')`.mapWith(Number),
      missed: sql`count(*) filter (where ${storeVisits.status} = 'missed')`.mapWith(Number),
    })
    .from(storeVisits)
    .where(and(gte(storeVisits.plannedAt, period.from), lt(storeVisits.plannedAt, period.to)));

  return row ?? { planned: 0, done: 0, missed: 0 };
};

export const storesIn = async (tx: Tx, period: Period) => {
  const within = (column: typeof b2bStores.createdAt | typeof b2bStores.decidedAt) =>
    sql`${column} >= ${period.from} and ${column} < ${period.to}`;

  const [row] = await tx
    .select({
      applied: sql`count(*) filter (where ${within(b2bStores.createdAt)})`.mapWith(Number),
      approved:
        sql`count(*) filter (where ${b2bStores.status} = 'active' and ${within(b2bStores.decidedAt)})`.mapWith(
          Number,
        ),
      pending: sql`count(*) filter (where ${b2bStores.status} = 'pending')`.mapWith(Number),
      active: sql`count(*) filter (where ${b2bStores.status} = 'active')`.mapWith(Number),
    })
    .from(b2bStores);

  return row ?? { applied: 0, approved: 0, pending: 0, active: 0 };
};

export const zoneStores = (tx: Tx) =>
  tx
    .select({
      id: zones.id,
      code: zones.code,
      name: zones.name,
      storesActive:
        sql`count(${b2bStores.id}) filter (where ${b2bStores.status} = 'active')`.mapWith(Number),
      storesTotal: sql`count(${b2bStores.id})`.mapWith(Number),
    })
    .from(zones)
    .leftJoin(b2bStores, eq(b2bStores.zoneId, zones.id))
    .groupBy(zones.id)
    .orderBy(asc(zones.code));
