import { z } from 'zod';
import { core } from '#/core.ts';

export const SALES_EVENTS = {
  posOrderPaid: 'sales.pos_order.paid',
  posOrderReturned: 'sales.pos_order.returned',
  dealCreated: 'sales.deal.created',
  dealChanged: 'sales.deal.changed',
  dealMoved: 'sales.deal.moved',
  dealWon: 'sales.deal.won',
  dealLost: 'sales.deal.lost',
  dealArchived: 'sales.deal.archived',
  dealRestored: 'sales.deal.restored',
  dealProductsChanged: 'sales.deal.products_changed',
} as const;

export const PosOrderEvent = z.object({ orderId: z.string() });

export const DealEvent = z.object({ dealId: z.string() });

const PosOrder = z.object({
  id: z.string(),
  number: z.string(),
  status: z.string(),
  branchId: z.string().nullable(),
  userId: z.string().nullable(),
  paidAt: z.coerce.date().nullable(),
  lines: z.array(z.object({ productId: z.string(), quantity: z.coerce.number() })),
});

export type PosOrder = z.infer<typeof PosOrder>;

export const readPosOrder = async (orgId: string, id: string): Promise<PosOrder> => {
  const response = await core.fetchPlugin(orgId, 'sales', '/v1/posOrders/get', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  });

  if (!response.ok) throw new Error(`sales answered ${response.status} for POS order ${id}`);

  return PosOrder.parse(await response.json());
};

const Deal = z.object({
  id: z.string(),
  number: z.string().nullable(),
  name: z.string(),
  probability: z.string(),
  archivedAt: z.coerce.date().nullish(),
  branchIds: z.array(z.string()),
  createdBy: z.string(),
  lines: z.array(
    z.object({
      productId: z.string().nullable(),
      quantity: z.coerce.number(),
      used: z.boolean(),
      branchId: z.string().nullable(),
    }),
  ),
});

export type Deal = z.infer<typeof Deal>;

export const readDeal = async (orgId: string, id: string): Promise<Deal | null> => {
  const response = await core.fetchPlugin(orgId, 'sales', '/v1/deals/get', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id }),
  });

  if (response.status === 404) return null;

  if (!response.ok) throw new Error(`sales answered ${response.status} for deal ${id}`);

  return Deal.parse(await response.json());
};
