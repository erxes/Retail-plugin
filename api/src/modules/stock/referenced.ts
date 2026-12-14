import { and, eq, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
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

export const postReferenced = async (tx: Tx, orgId: string, input: ReferencedDocument) => {
  const { lines, userId, ...fields } = input;
  const number = await nextNumber(tx, orgId, fields.kind);

  const [created] = await tx
    .insert(stockDocuments)
    .values({ ...fields, orgId, number, createdBy: userId })
    .returning({ id: stockDocuments.id });

  if (!created) throw new Error(`${fields.referenceType} ${fields.referenceId}: not saved`);

  await insertLines(tx, orgId, created.id, lines);

  const draft = await documentWithLines(tx, created.id);
  const plan = await planOf(tx, draft);

  await writePosting(tx, { orgId, userId }, draft, plan);

  return { documentId: created.id, number, shortages: plan.shortages };
};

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

const earlier = (one: Date | null | undefined, other: Date | null | undefined) =>
  one && other ? (one < other ? one : other) : (one ?? other ?? null);

const giveBack = (taken: Taken, quantity: number) => {
  const lines = new Map<string | null, LineRow>();
  let left = quantity;

  for (const row of taken) {
    const give = Math.min(row.quantity, left);

    if (give <= 0) continue;

    left -= give;

    const line = lines.get(row.lotNumber);
    const value = (line ? line.quantity * line.unitCost : 0) + (give * row.value) / row.quantity;
    const total = (line?.quantity ?? 0) + give;

    lines.set(row.lotNumber, {
      productId: row.productId,
      quantity: total,
      unitCost: value / total,
      lotNumber: row.lotNumber,
      expiresAt: earlier(line?.expiresAt, row.expiresAt),
    });
  }

  return [...lines.values()];
};

export const linesBack = async (
  tx: Tx,
  reference: Reference,
  branchId: string,
  goods: { productId: string; quantity: number }[],
) => {
  const taken = (await takenBy(tx, reference)).filter((row) => row.branchId === branchId);

  return goods.flatMap(({ productId, quantity }) => {
    const lines = giveBack(
      taken.filter((row) => row.productId === productId && row.quantity > 0),
      quantity,
    );

    const short = quantity - lines.reduce((sum, line) => sum + line.quantity, 0);
    const open = lines.find((line) => !line.lotNumber);

    if (short <= 0) return lines;

    return open
      ? lines.map((line) =>
          line === open
            ? {
                ...line,
                quantity: line.quantity + short,
                unitCost: (line.unitCost * line.quantity) / (line.quantity + short),
              }
            : line,
        )
      : [...lines, { productId, quantity: short, unitCost: 0 }];
  });
};

const keyOf = (row: { branchId: string; productId: string }) => `${row.branchId}/${row.productId}`;

const differences = (wanted: Wanted[], taken: Taken) => {
  const takenByKey = Map.groupBy(taken, keyOf);
  const wantedByKey = new Map(wanted.map((row) => [keyOf(row), row]));
  const branches = new Map<string, { out: LineRow[]; back: LineRow[] }>();

  for (const id of new Set([...wantedByKey.keys(), ...takenByKey.keys()])) {
    const rows = takenByKey.get(id) ?? [];
    const first = wantedByKey.get(id) ?? rows[0];

    if (!first) continue;

    const { branchId, productId } = first;
    const takenSoFar = rows.reduce((sum, row) => sum + row.quantity, 0);
    const diff = (wantedByKey.get(id)?.quantity ?? 0) - takenSoFar;
    const branch = branches.get(branchId) ?? { out: [], back: [] };

    if (diff > 0) branch.out.push({ productId, quantity: diff, unitCost: 0 });

    if (diff < 0) branch.back.push(...giveBack(rows, -diff));

    branches.set(branchId, branch);
  }

  return branches;
};

export const settle = async (
  tx: Tx,
  orgId: string,
  input: Reference & { wanted: Wanted[]; documentDate: Date; note: string; userId: string },
) => {
  const { wanted, note, ...fields } = input;
  const reference = { referenceType: fields.referenceType, referenceId: fields.referenceId };
  const branches = differences(wanted, await takenBy(tx, reference));

  const documents = [...branches].flatMap(([branchId, { out, back }]) => [
    ...(out.length > 0 ? [{ ...fields, kind: 'issue' as const, branchId, note, lines: out }] : []),
    ...(back.length > 0
      ? [{ ...fields, kind: 'receipt' as const, branchId, note: `${note} returned`, lines: back }]
      : []),
  ]);

  const posted = await Promise.all(
    documents.map((document) => postReferenced(tx, orgId, document)),
  );

  return posted.flatMap((one) => one.shortages);
};
