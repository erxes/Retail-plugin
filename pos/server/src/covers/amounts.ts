import { randomUUID } from 'node:crypto';
import type { CoverDetail } from '@retail/api/pos-client';
import { and, desc, eq, gte, lt, ne } from 'drizzle-orm';
import { db, type Tx } from '#/db/client.ts';
import { covers } from '#/db/schema.ts';
import type { Till } from '#/orders/save.ts';
import { countedTypes, coverOf, editableCover, meaningful, refused } from './stored.ts';
import { takingsOf } from './takings.ts';

/** The till's clock and the hub's may differ a little. */
const CLOCK_SKEW = 60_000;

type Open = Awaited<ReturnType<typeof editableCover>>;

/**
 * The cashier's cash-ups around this one: where the one before it ended, and whether one comes
 * after. A new cash-up comes after them all.
 */
const neighbours = async (tx: Tx, posId: string, userId: string, cover?: Open) => {
  const others = and(
    eq(covers.posId, posId),
    eq(covers.userId, userId),
    cover ? ne(covers.id, cover.id) : undefined,
  );

  const [before] = await tx
    .select({ endAt: covers.endAt })
    .from(covers)
    .where(and(others, cover ? lt(covers.endAt, cover.endAt) : undefined))
    .orderBy(desc(covers.endAt))
    .limit(1);

  const [after] = cover
    ? await tx
        .select({ id: covers.id })
        .from(covers)
        .where(and(others, gte(covers.endAt, cover.endAt)))
        .limit(1)
    : [];

  return { before: before?.endAt, hasLater: Boolean(after) };
};

/** Refuses an end the cash-up can't have; says why in the cashier's words. */
const checkEnd = (
  endAt: Date,
  cover: Open | undefined,
  around: { before?: Date; hasLater: boolean },
) => {
  if (endAt.getTime() > Date.now() + CLOCK_SKEW) {
    throw refused('Хаалт дуусах огноо, цаг одоогийн мөчөөс хэтрэхгүй байх ёстой');
  }

  if (cover?.ordersDeletedAt) {
    throw refused('Энэ хаалтын захиалгууд hub-аас цэвэрлэгдсэн тул дүнг дахин татахгүй');
  }

  // Moving it would leave orders between the two in neither, or in both.
  if (cover && around.hasLater && endAt.getTime() !== cover.endAt.getTime()) {
    throw refused('Дараагийн хаалт үүссэн тул дуусах огноог өөрчлөхгүй');
  }

  if (around.before && endAt <= around.before) {
    throw refused('Хаалт дуусах огноо өмнөх хаалтын төгсгөлөөс хойш байх ёстой');
  }
};

/**
 * The cash-up's parts with what the orders took: each type the POS counts or sold by. As the
 * old client did on every fetch, a type other than cash starts counted at what was sold; the
 * cash keeps its notes, and a card type its terminal's settlements.
 */
const partsOf = (till: Till, kept: CoverDetail[], byType: Map<string, number>) =>
  [...new Set([...countedTypes(till), ...byType.keys(), ...kept.map((one) => one.paidType)])]
    .map((paidType): CoverDetail => {
      const before = kept.find((one) => one.paidType === paidType);
      const expected = byType.get(paidType) ?? 0;

      return {
        paidType,
        expected,
        counted: paidType === 'cash' ? (before?.counted ?? 0) : Math.max(expected, 0),
        paidSummary: before?.paidSummary ?? [],
        terminalResults: before?.terminalResults ?? [],
      };
    })
    .filter(meaningful(till));

/**
 * Counts what the cashier's paid orders took up to `endAt` into a cash-up: a new one without
 * `id`, else that one again while it isn't confirmed. It begins where the cashier's cash-up
 * before it ended, or at the first of these orders. The cash-up is its cashier's whoever asks:
 * an admin fetching a cashier's counts that cashier's orders.
 */
export const fetchAmounts = (till: Till, input: { id?: string; endAt: Date }) =>
  db.transaction(
    async (tx) => {
      const cover = input.id ? await editableCover(tx, till, input.id) : undefined;
      const userId = cover?.userId ?? till.userId;
      const around = await neighbours(tx, till.posId, userId, cover);

      checkEnd(input.endAt, cover, around);

      const { byType, first } = await takingsOf(tx, {
        posId: till.posId,
        userId,
        after: around.before,
        endAt: input.endAt,
      });

      const now = new Date();
      const id = cover?.id ?? randomUUID();

      const fields = {
        beginAt: around.before ?? first ?? input.endAt,
        endAt: input.endAt,
        details: partsOf(till, cover?.details ?? [], byType),
        updatedBy: till.userId,
        updatedAt: now,
      };

      if (cover) await tx.update(covers).set(fields).where(eq(covers.id, id));
      else
        await tx
          .insert(covers)
          .values({ ...fields, id, posId: till.posId, userId, createdAt: now });

      return coverOf(tx, till, id);
    },
    { behavior: 'immediate' },
  );
