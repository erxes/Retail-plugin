import { and, eq, sql } from 'drizzle-orm';
import { inTurn, type Tx } from '#/db/client.ts';
import { stockDocuments, stockMoves } from '#/db/schema.ts';
import { documentWithLines, insertLines } from './documents.ts';
import { nextNumber } from './numbers.ts';
import { planOf, writePosting } from './post.ts';
import type { LineRow, StockKind } from './schemas.ts';

export interface Reference {
  referenceType: string;
  referenceId: string;
}

export interface ReferencedDocument extends Reference {
  kind: StockKind;
  branchId: string;
  documentDate: Date;
  note: string;
  userId: string;
  lines: LineRow[];
}

export const documentsOf = (tx: Tx, { referenceType, referenceId }: Reference) =>
  tx
    .select({
      id: stockDocuments.id,
      number: stockDocuments.number,
      kind: stockDocuments.kind,
      branchId: stockDocuments.branchId,
      documentDate: stockDocuments.documentDate,
      note: stockDocuments.note,
      createdBy: stockDocuments.createdBy,
    })
    .from(stockDocuments)
    .where(
      and(
        eq(stockDocuments.referenceType, referenceType),
        eq(stockDocuments.referenceId, referenceId),
      ),
    )
    .orderBy(stockDocuments.createdAt);

const post = async (tx: Tx, orgId: string, input: ReferencedDocument, exact: boolean) => {
  const { lines, userId, ...fields } = input;
  const number = await nextNumber(tx, orgId, fields.kind);

  const [created] = await tx
    .insert(stockDocuments)
    .values({ ...fields, orgId, number, createdBy: userId })
    .returning({ id: stockDocuments.id });

  if (!created) throw new Error(`${fields.referenceType} ${fields.referenceId}: not saved`);

  await insertLines(tx, orgId, created.id, lines);

  const draft = await documentWithLines(tx, created.id);
  const plan = await planOf(tx, draft, exact);

  await writePosting(tx, { orgId, userId }, draft, plan);

  return { documentId: created.id, number, shortages: plan.shortages };
};

/** Posts a document for a record; goods coming into a warehouse land at their gates. */
export const postReferenced = (tx: Tx, orgId: string, input: ReferencedDocument) =>
  post(tx, orgId, input, false);

/** What a record wants of a product at a branch: taken out (more than 0) or brought in (less). */
export interface Wanted {
  branchId: string;
  productId: string;
  quantity: number;
}

const takenBy = (tx: Tx, { referenceType, referenceId }: Reference) =>
  tx
    .select({
      branchId: stockMoves.branchId,
      productId: stockMoves.productId,
      lotNumber: stockMoves.lotNumber,
      expiresAt: stockMoves.expiresAt,
      quantity: sql`-coalesce(sum(${stockMoves.quantity}), 0)`.mapWith(Number),
      value: sql`-coalesce(sum(${stockMoves.quantity} * ${stockMoves.unitCost}), 0)`.mapWith(
        Number,
      ),
    })
    .from(stockMoves)
    .innerJoin(stockDocuments, eq(stockDocuments.id, stockMoves.documentId))
    .where(
      and(
        eq(stockDocuments.referenceType, referenceType),
        eq(stockDocuments.referenceId, referenceId),
      ),
    )
    .groupBy(stockMoves.branchId, stockMoves.productId, stockMoves.lotNumber, stockMoves.expiresAt)
    .orderBy(sql`${stockMoves.expiresAt} desc nulls first`);

type Taken = Awaited<ReturnType<typeof takenBy>>;

const sumOf = (lines: LineRow[]) => lines.reduce((sum, line) => sum + line.quantity, 0);

/** Lines for up to `quantity`, from the lots and costs of what was taken. */
const giveBack = (taken: Taken, quantity: number) => {
  const lines: LineRow[] = [];
  let left = quantity;

  for (const row of taken) {
    const give = Math.min(row.quantity, left);

    if (give <= 0) continue;

    left -= give;
    lines.push({
      productId: row.productId,
      quantity: give,
      unitCost: row.value / row.quantity,
      lotNumber: row.lotNumber,
      expiresAt: row.expiresAt,
    });
  }

  return lines;
};

/** One line per product and lot, as a document keeps them. */
const merged = (lines: LineRow[]) =>
  [...Map.groupBy(lines, (line) => `${line.productId}/${line.lotNumber ?? ''}`).values()].flatMap(
    (same) => {
      const [first] = same;
      const quantity = sumOf(same);
      const value = same.reduce((sum, line) => sum + line.quantity * line.unitCost, 0);

      return first ? [{ ...first, quantity, unitCost: quantity > 0 ? value / quantity : 0 }] : [];
    },
  );

/**
 * Lines that bring `quantity` of a product in: what was taken here first, then what left
 * elsewhere (a transfer's source) with its lots and costs, then the rest at no cost.
 */
const comingIn = (here: Taken, elsewhere: Taken, productId: string, quantity: number) => {
  const back = giveBack(here, quantity);
  const carried = giveBack(elsewhere, quantity - sumOf(back));
  const rest = quantity - sumOf(back) - sumOf(carried);

  return [...back, ...carried, ...(rest > 0 ? [{ productId, quantity: rest, unitCost: 0 }] : [])];
};

export const linesBack = async (
  tx: Tx,
  reference: Reference,
  goods: { productId: string; quantity: number }[],
) => {
  const taken = (await takenBy(tx, reference)).filter((row) => row.quantity > 0);

  return merged(
    goods.flatMap(({ productId, quantity }) =>
      comingIn(
        taken.filter((row) => row.productId === productId),
        [],
        productId,
        quantity,
      ),
    ),
  );
};

const keyOf = (row: { branchId: string; productId: string }) => `${row.branchId}/${row.productId}`;

const differences = (wanted: Wanted[], taken: Taken) => {
  const takenByKey = Map.groupBy(taken, keyOf);
  const wantedByKey = new Map(wanted.map((row) => [keyOf(row), row]));
  const branches = new Map<string, { out: LineRow[]; back: LineRow[]; arriving: boolean }>();

  for (const id of new Set([...wantedByKey.keys(), ...takenByKey.keys()])) {
    const rows = takenByKey.get(id) ?? [];
    const first = wantedByKey.get(id) ?? rows[0];

    if (!first) continue;

    const { branchId, productId } = first;
    const takenSoFar = rows.reduce((sum, row) => sum + row.quantity, 0);
    const wants = wantedByKey.get(id)?.quantity ?? 0;
    const diff = wants - takenSoFar;
    const branch = branches.get(branchId) ?? { out: [], back: [], arriving: wants < 0 };

    const elsewhere = taken.filter(
      (row) => row.productId === productId && row.branchId !== branchId && row.quantity > 0,
    );

    if (diff > 0) branch.out.push({ productId, quantity: diff, unitCost: 0 });

    if (diff < 0) branch.back.push(...merged(comingIn(rows, elsewhere, productId, -diff)));

    branches.set(branchId, branch);
  }

  return branches;
};

/**
 * Brings what a record has taken, by its reference, to what it wants now, at exactly the
 * branches it names. Running it twice changes nothing.
 */
export const settle = async (
  tx: Tx,
  orgId: string,
  input: Reference & { wanted: Wanted[]; documentDate: Date; note: string; userId: string },
) => {
  const { wanted, note, ...fields } = input;
  const reference = { referenceType: fields.referenceType, referenceId: fields.referenceId };
  const branches = differences(wanted, await takenBy(tx, reference));

  const documents = [...branches].flatMap(([branchId, { out, back, arriving }]) => [
    ...(out.length > 0 ? [{ ...fields, kind: 'issue' as const, branchId, note, lines: out }] : []),
    ...(back.length > 0
      ? [
          {
            ...fields,
            kind: 'receipt' as const,
            branchId,
            note: arriving ? note : `${note} returned`,
            lines: back,
          },
        ]
      : []),
  ]);

  const posted = await inTurn(documents, (document) => post(tx, orgId, document, true));

  return posted.flatMap((one) => one.shortages);
};
