import { withOrg } from '#/db/client.ts';
import { logger } from '#/logger.ts';
import { lockLedger } from './post.ts';
import { settle, type Wanted } from './referenced.ts';
import { reserve } from './reservations.ts';
import { type Deal, readDeal } from './sales.ts';

const goodsOf = (orgId: string, deal: Deal): Wanted[] => {
  const fallback = deal.branchIds.length === 1 ? (deal.branchIds[0] ?? null) : null;

  const lines = deal.lines.flatMap(({ productId, quantity, used, branchId }) => {
    const branch = branchId ?? fallback;

    if (!productId || !used || quantity <= 0) return [];

    if (!branch) {
      logger.info({ orgId, dealId: deal.id, productId }, 'deal line names no branch to take from');

      return [];
    }

    return [{ branchId: branch, productId, quantity }];
  });

  return [...Map.groupBy(lines, (line) => `${line.branchId}/${line.productId}`).values()].flatMap(
    ([first, ...rest]) =>
      first
        ? [{ ...first, quantity: rest.reduce((sum, line) => sum + line.quantity, first.quantity) }]
        : [],
  );
};

const isOpen = (deal: Deal) =>
  deal.probability !== 'won' && deal.probability !== 'lost' && !deal.archivedAt;

export const settleDeal = async (
  orgId: string,
  dealId: string,
  userId: string | null,
  read = readDeal,
) => {
  const deal = await read(orgId, dealId);

  const goods = deal ? goodsOf(orgId, deal) : [];
  const reference = { referenceType: 'sales.deal', referenceId: dealId };
  const note = `Deal ${deal?.number ?? deal?.name ?? dealId}`;

  const shortages = await withOrg(orgId, async (tx) => {
    await lockLedger(tx, orgId);
    await reserve(tx, orgId, { ...reference, note }, deal && isOpen(deal) ? goods : []);

    return settle(tx, orgId, {
      ...reference,
      wanted: deal?.probability === 'won' ? goods : [],
      documentDate: new Date(),
      note,
      userId: userId ?? deal?.createdBy ?? 'plugin:sales',
    });
  });

  if (shortages.length > 0) logger.warn({ orgId, dealId, shortages }, 'deal took stock below 0');
};
