import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { addDays, momentIn, TimeZone } from '#/days.ts';
import { branchesWithin } from '#/modules/places/leaves.ts';
import { listProducts, lookupProducts } from '#/modules/products/core.ts';
import { stockAsOf } from '#/modules/stock/core.ts';
import { type Flow, type FlowSource, flowsOf } from '#/modules/stock/flows.ts';
import { reads } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';

const MovementRow = z.object({
  productId: z.string(),
  name: z.string(),
  code: z.string(),
  openingUnits: z.number(),
  received: z.number(),
  pos: z.number(),
  orders: z.number(),
  otherOut: z.number(),
  transferred: z.number(),
  adjusted: z.number(),
  closingUnits: z.number(),
});

const Day = z.iso.date();

const sumOf = (flows: Flow[], sources: FlowSource[], sign = 1) =>
  flows
    .filter((flow) => sources.includes(flow.source))
    .reduce((sum, flow) => sum + sign * flow.quantity, 0);

export const movement = reads(PERMISSIONS.stockView)
  .route({
    method: 'GET',
    summary:
      'Stock movement by product for a period, in units: opening, received, out (POS, delivered orders, other issues), transfers, adjustments and closing',
  })
  .input(
    z.object({
      from: Day,
      to: Day,
      branchId: z.string().optional(),
      timeZone: TimeZone.default('UTC'),
    }),
  )
  .output(z.array(MovementRow))
  .handler(async ({ input: { from, to, branchId, timeZone }, context: { tx, member } }) => {
    if (from > to) {
      throw new ORPCError('BAD_REQUEST', { message: 'The period starts after it ends' });
    }

    const period = { from: momentIn(from, 0, timeZone), to: momentIn(addDays(to, 1), 0, timeZone) };

    const flows = Map.groupBy(
      await flowsOf(tx, period, timeZone, branchId),
      (flow) => flow.productId,
    );

    const branches = branchId ? await branchesWithin(tx, branchId) : undefined;
    const ids = (await listProducts(member.orgId, {})).map((product) => product.id);
    const all = [...new Set([...ids, ...flows.keys()])];

    const [opening, closing, named] = await Promise.all([
      stockAsOf(member.orgId, all, branches, period.from),
      stockAsOf(member.orgId, all, branches, period.to),
      lookupProducts(member.orgId, all),
    ]);

    return all
      .filter((productId) => opening(productId) !== 0 || flows.has(productId))
      .toSorted()
      .map((productId) => {
        const of = flows.get(productId) ?? [];

        return {
          productId,
          name: named.get(productId)?.name ?? productId,
          code: named.get(productId)?.code ?? '',
          openingUnits: opening(productId),
          received: sumOf(of, ['receipt']),
          pos: sumOf(of, ['pos'], -1),
          orders: sumOf(of, ['orders'], -1),
          otherOut: sumOf(of, ['issue'], -1),
          transferred: sumOf(of, ['transfer']),
          adjusted: sumOf(of, ['adjustment', 'count']),
          closingUnits: closing(productId),
        };
      });
  });
