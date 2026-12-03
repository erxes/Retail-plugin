import type { DeliveredEvent } from '@erxes/plugin-sdk';
import { settleDeal } from '#/modules/stock/deals.ts';
import { settlePosOrder } from '#/modules/stock/pos.ts';
import { DealEvent, PosOrderEvent, SALES_EVENTS } from '#/modules/stock/sales.ts';

const posOrder = (event: DeliveredEvent) =>
  settlePosOrder(event.organizationId, PosOrderEvent.parse(event.data.payload).orderId);

const deal = (event: DeliveredEvent) =>
  settleDeal(
    event.organizationId,
    DealEvent.parse(event.data.payload).dealId,
    event.data.actorType === 'user' ? event.data.actorId : null,
  );

const HANDLERS: Record<string, (event: DeliveredEvent) => Promise<void>> = {
  [SALES_EVENTS.posOrderPaid]: posOrder,
  [SALES_EVENTS.posOrderReturned]: posOrder,
  [SALES_EVENTS.dealCreated]: deal,
  [SALES_EVENTS.dealChanged]: deal,
  [SALES_EVENTS.dealMoved]: deal,
  [SALES_EVENTS.dealWon]: deal,
  [SALES_EVENTS.dealLost]: deal,
  [SALES_EVENTS.dealArchived]: deal,
  [SALES_EVENTS.dealRestored]: deal,
  [SALES_EVENTS.dealProductsChanged]: deal,
};

export const manifestSubscriptions = Object.keys(HANDLERS);

export const runEvent = async (event: DeliveredEvent) => {
  await HANDLERS[event.type]?.(event);
};
