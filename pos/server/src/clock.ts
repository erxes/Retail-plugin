import { desc, eq } from 'drizzle-orm';
import { db } from '#/db/client.ts';
import { orders, type poses } from '#/db/schema.ts';

// The device's clock, which dates its sales: a till's may be set wrong, or start from 2015 after its
// power went. Its cashier is told, and sells on.

/** Milliseconds that only go on, whatever is done to the clock: for how long ago something was. */
export const ticks = () => performance.now();

/** A clock off by less is right enough. */
const RIGHT_WITHIN = 5 * 60_000;

/** How far off the clock was, in ms, and when: by the clock and by the ticks. */
interface Reading {
  off: number;
  at: number;
  ticks: number;
}

/** What each retail's last answer said, by its address. */
const readings = new Map<string, Reading>();

/** Reads how far off the clock is from an answer's `Date` header. */
export const readClock = (retailUrl: string, date: string | null) => {
  const right = Date.parse(date ?? '');
  const at = Date.now();

  if (!Number.isNaN(right)) readings.set(retailUrl, { off: at - right, at, ticks: ticks() });
};

/**
 * How far off the clock is now, by the last answer. Gone on less than the ticks, it was set back.
 * Gone on more, it was set forward, or the device slept, when ticks stand still: that may put right a
 * clock that was behind, but calls none wrong.
 */
const offSince = (last: Reading) => {
  const moved = Date.now() - last.at - (ticks() - last.ticks);
  const off = last.off + moved;

  return moved > 0 ? Math.min(off, Math.max(last.off, 0)) : off;
};

type KeptTimes = Pick<typeof poses.$inferSelect, 'id' | 'retailUrl' | 'pulledAt' | 'stockAt'>;

/** The newest time the hub has kept for the POS: a right clock is past it. */
const newestKept = async ({ id, pulledAt, stockAt }: KeptTimes) => {
  const [order] = await db
    .select({ createdAt: orders.createdAt })
    .from(orders)
    .where(eq(orders.posId, id))
    .orderBy(desc(orders.createdAt))
    .limit(1);

  return Math.max(pulledAt.getTime(), stockAt?.getTime() ?? 0, order?.createdAt.getTime() ?? 0);
};

/**
 * How many minutes the device's clock is ahead, behind when negative; null when it is right, or
 * nothing says otherwise. With no answer from its retail since the hub started, all there is to go by
 * is what it kept.
 */
export const clockOff = async (pos: KeptTimes) => {
  const last = pos.retailUrl === null ? undefined : readings.get(pos.retailUrl);
  const off = last ? offSince(last) : Math.min(0, Date.now() - (await newestKept(pos)));

  return Math.abs(off) < RIGHT_WITHIN ? null : Math.round(off / 60_000);
};
