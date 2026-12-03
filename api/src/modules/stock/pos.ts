import { withOrg } from '#/db/client.ts';
import { logger } from '#/logger.ts';
import { lockLedger } from './post.ts';
import { settle, type Wanted } from './referenced.ts';
import { type PosOrder, readPosOrder } from './sales.ts';

const SALES = 'plugin:sales';

const wantedOf = (order: PosOrder): Wanted[] => {
  const { branchId } = order;

  if (order.status === 'return' || !order.paidAt || !branchId) return [];

  return [...Map.groupBy(order.lines, (line) => line.productId)]
    .map(([productId, lines]) => ({
      branchId,
      productId,
      quantity: lines.reduce((sum, line) => sum + line.quantity, 0),
    }))
    .filter((line) => line.quantity > 0);
};

export const settlePosOrder = async (orgId: string, orderId: string, readOrder = readPosOrder) => {
  const order = await readOrder(orgId, orderId);

  const shortages = await withOrg(orgId, async (tx) => {
    await lockLedger(tx, orgId);

    return settle(tx, orgId, {
      referenceType: 'sales.pos_order',
      referenceId: orderId,
      wanted: wantedOf(order),
      documentDate: order.status === 'return' ? new Date() : (order.paidAt ?? new Date()),
      note: `POS order ${order.number}`,
      userId: order.userId ?? SALES,
    });
  });

  if (shortages.length > 0)
    logger.warn({ orgId, orderId, shortages }, 'POS sale took stock below 0');
};
