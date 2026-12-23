import { passCoreError } from '@erxes/plugin-sdk';
import { ORPCError } from '@orpc/server';
import { and, count, eq, inArray, isNotNull, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { core } from '#/core.ts';
import { inTurn, type Tx } from '#/db/client.ts';
import {
  gates,
  orders,
  pickLists,
  places,
  productPlaces,
  stockDocuments,
  stockLines,
} from '#/db/schema.ts';
import { documentDoc, sendDocument } from '#/modules/stock/moves.ts';
import { nextNumber } from '#/modules/stock/numbers.ts';
import { queueStock } from '#/modules/stock/send.ts';
import { callsCore } from '#/orpc.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { checkReach } from './access.ts';
import { Id, unitsOf, warehouseOf } from './places.ts';

// A warehouse set up before gates were retail's own has its gates as branches under it, with
// stock at each. Converting measures that first; once nothing is open there, it makes the gates
// retail's, moves the products onto them and moves the stock once to the warehouse's branch and
// department, in the lots it is in. Old branches stay in core; history is not recounted.

const Measured = z.object({
  gates: z.array(
    z.object({
      branchId: z.string(),
      name: z.string(),
      keeperId: z.string().nullable(),
      products: z.number(),
      units: z.number(),
    }),
  ),
  /** What the warehouse holds in no department: moved to its department with the gates'. */
  unplacedUnits: z.number(),
  openOrders: z.number(),
  draftDocuments: z.number(),
  openLists: z.number(),
  heldLots: z.number(),
  /** Nothing open, nothing held: the conversion may run. */
  ready: z.boolean(),
  /** The transfers that moved the stock, once it ran. */
  documentIds: z.array(z.string()),
});

type Measured = z.infer<typeof Measured>;

const convertErrors = {
  NOT_READY: {
    status: 409,
    message: 'Finish what is open at the warehouse first: orders, drafts, pick lists, held lots',
    data: Measured,
  },
};

/** What a place holds in core in no department, lot by lot. */
const lotsAtBranch = async (orgId: string, branchId: string) =>
  (
    await core
      .forOrg(orgId)
      .stockMoves.balances({ branchId, departmentId: '_' })
      .catch(passCoreError('stock'))
  ).data.filter((lot) => lot.count !== 0);

type Lot = Awaited<ReturnType<typeof lotsAtBranch>>[number];

const unitsIn = (lots: Lot[]) => lots.reduce((sum, lot) => sum + lot.count, 0);

/** A transaction in the member's organisation, as `callsCore` hands it. */
type InOrg = <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;

interface OldGate {
  branchId: string;
  keeperId: string | null;
  position: number;
}

/** What is open at the warehouse and its old gates: work a move of its stock would break. */
const openWork = (inOrg: InOrg, warehouseBranchId: string, branches: string[]) =>
  inOrg(async (tx) => {
    const all = [warehouseBranchId, ...branches];

    const [orderCount] = await tx
      .select({ value: count() })
      .from(orders)
      .where(
        and(
          inArray(orders.status, ['draft', 'accepted', 'shipped']),
          or(inArray(orders.branchId, all), inArray(orders.toBranchId, all)),
        ),
      );

    const [draftCount] = await tx
      .select({ value: count() })
      .from(stockDocuments)
      .where(
        and(
          eq(stockDocuments.status, 'draft'),
          or(inArray(stockDocuments.branchId, all), inArray(stockDocuments.toBranchId, all)),
        ),
      );

    const [listCount] = branches.length
      ? await tx
          .select({ value: count() })
          .from(pickLists)
          .where(and(inArray(pickLists.gateBranchId, branches), ne(pickLists.status, 'done')))
      : [{ value: 0 }];

    const placed = await tx
      .select({ gateBranchId: productPlaces.gateBranchId, value: count() })
      .from(productPlaces)
      .where(
        and(
          eq(productPlaces.warehouseBranchId, warehouseBranchId),
          isNotNull(productPlaces.gateBranchId),
        ),
      )
      .groupBy(productPlaces.gateBranchId);

    return {
      orders: orderCount?.value ?? 0,
      drafts: draftCount?.value ?? 0,
      lists: listCount?.value ?? 0,
      placed: new Map(placed.map((row) => [row.gateBranchId, row.value])),
    };
  });

interface Plan {
  warehouseBranchId: string;
  departmentId: string;
  old: OldGate[];
  names: Map<string, { name: string; code: string | null }>;
  /** The places whose stock moves, with the lots each holds. */
  moving: [string, Lot[]][];
}

/** Each old gate as retail's own, with the products that were at it. */
const makeGates = (tx: Tx, member: { orgId: string; userId: string }, plan: Plan) =>
  inTurn(plan.old, async (gate) => {
    const [made] = await tx
      .insert(gates)
      .values({
        orgId: member.orgId,
        warehouseBranchId: plan.warehouseBranchId,
        name: plan.names.get(gate.branchId)?.name ?? gate.branchId,
        code: plan.names.get(gate.branchId)?.code ?? null,
        keeperId: gate.keeperId,
        position: gate.position,
        createdBy: member.userId,
      })
      .onConflictDoNothing({ target: [gates.orgId, gates.warehouseBranchId, gates.name] })
      .returning({ id: gates.id });

    if (made)
      await tx
        .update(productPlaces)
        .set({ gateId: made.id, gateBranchId: null, updatedBy: member.userId })
        .where(
          and(
            eq(productPlaces.warehouseBranchId, plan.warehouseBranchId),
            eq(productPlaces.gateBranchId, gate.branchId),
          ),
        );
  });

/** Makes the old gates retail's, moves their products onto them and their stock, in one go. */
const convert = async (member: { orgId: string; userId: string }, inOrg: InOrg, plan: Plan) => {
  const documentIds = await inOrg(async (tx) => {
    await tx
      .update(places)
      .set({ departmentId: plan.departmentId })
      .where(eq(places.branchId, plan.warehouseBranchId));

    await makeGates(tx, member, plan);

    await tx.delete(places).where(
      and(
        eq(places.kind, 'gate'),
        inArray(
          places.branchId,
          plan.old.map((gate) => gate.branchId),
        ),
      ),
    );

    return inTurn(plan.moving, async ([branchId, lots]) => {
      const [doc] = await tx
        .insert(stockDocuments)
        .values({
          orgId: member.orgId,
          number: await nextNumber(tx, member.orgId, 'transfer'),
          kind: 'transfer',
          status: 'posted',
          branchId,
          departmentId: null,
          toBranchId: plan.warehouseBranchId,
          toDepartmentId: plan.departmentId,
          note: 'Хаалганы үлдэгдлийг агуулахад шилжүүлэв',
          referenceType: 'retail.gate_conversion',
          referenceId: plan.warehouseBranchId,
          createdBy: member.userId,
          postedBy: member.userId,
          postedAt: new Date(),
        })
        .returning({ id: stockDocuments.id });

      if (!doc) throw new ORPCError('INTERNAL_SERVER_ERROR');

      await tx.insert(stockLines).values(
        lots
          .filter((lot) => lot.count > 0)
          .map((lot, position) => ({
            orgId: member.orgId,
            documentId: doc.id,
            position,
            productId: lot.productId,
            quantity: lot.count,
            lotNumber: lot.lotNumber,
            expiresAt: lot.expiresOn ? new Date(`${lot.expiresOn}T00:00:00Z`) : null,
          })),
      );

      await queueStock(tx, member.orgId, documentDoc({ kind: 'transfer', id: doc.id }));

      return doc.id;
    });
  });

  await inTurn(documentIds, (id) => sendDocument(member.orgId, id));

  return documentIds;
};

const convertGates = callsCore(PERMISSIONS.placeManage)
  .route({
    summary:
      'Measure a warehouse’s old gates (branches under it) and, unless it is a check, make them retail’s gates: products moved onto them, stock moved once to the warehouse’s department in its lots. Refused while work is open there',
  })
  .errors(convertErrors)
  .input(
    z.object({
      warehouseBranchId: Id,
      /** The department the warehouse keeps its stock in from now: its own, when it has one. */
      departmentId: Id.optional(),
      dryRun: z.boolean().default(true),
    }),
  )
  .output(Measured)
  .handler(async ({ input, context: { member, inOrg }, errors }) => {
    await checkReach(member, input.warehouseBranchId);

    const { warehouse, old } = await inOrg(async (tx) => ({
      warehouse: await warehouseOf(tx, input.warehouseBranchId),
      old: await tx
        .select({ branchId: places.branchId, keeperId: places.keeperId, position: places.position })
        .from(places)
        .where(and(eq(places.kind, 'gate'), eq(places.parentBranchId, input.warehouseBranchId))),
    }));

    const departmentId = input.departmentId ?? warehouse.departmentId;
    const units = await unitsOf(member.orgId);

    if (!departmentId || units.get(departmentId)?.kind !== 'department')
      throw new ORPCError('BAD_REQUEST', { message: 'Pick the department the warehouse keeps' });

    const branches = old.map((gate) => gate.branchId);

    const lotsOf = new Map(
      await Promise.all(
        [input.warehouseBranchId, ...branches].map(
          async (branchId) => [branchId, await lotsAtBranch(member.orgId, branchId)] as const,
        ),
      ),
    );

    const open = await openWork(inOrg, input.warehouseBranchId, branches);
    const heldLots = [...lotsOf.values()].flat().filter((lot) => lot.heldAt !== null).length;

    const measured: Measured = {
      gates: old.map((gate) => ({
        branchId: gate.branchId,
        name: units.get(gate.branchId)?.name ?? gate.branchId,
        keeperId: gate.keeperId,
        products: open.placed.get(gate.branchId) ?? 0,
        units: unitsIn(lotsOf.get(gate.branchId) ?? []),
      })),
      unplacedUnits:
        warehouse.departmentId === null ? unitsIn(lotsOf.get(input.warehouseBranchId) ?? []) : 0,
      openOrders: open.orders,
      draftDocuments: open.drafts,
      openLists: open.lists,
      heldLots,
      ready: open.orders === 0 && open.drafts === 0 && open.lists === 0 && heldLots === 0,
      documentIds: [],
    };

    if (input.dryRun) return measured;

    if (!measured.ready) throw errors.NOT_READY({ data: measured });

    const documentIds = await convert(member, inOrg, {
      warehouseBranchId: input.warehouseBranchId,
      departmentId,
      old,
      names: new Map(
        branches.map((branchId) => [
          branchId,
          { name: units.get(branchId)?.name ?? branchId, code: units.get(branchId)?.code ?? null },
        ]),
      ),
      moving: [...lotsOf].filter(
        ([branchId, lots]) =>
          (branchId !== input.warehouseBranchId || warehouse.departmentId === null) &&
          lots.length > 0,
      ),
    });

    return { ...measured, documentIds };
  });

export const convertProcedures = { convertGates };
