import type { PluginTransfers } from '@erxes/core-contract';
import { and, eq, like } from 'drizzle-orm';
import type { z } from 'zod';
import { inTurn, withOrg } from '#/db/client.ts';
import { stockDocuments, stockLines } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { reachOf, reaches } from '#/modules/places/access.ts';
import { named, unitsOf } from '#/modules/places/places.ts';
import { listProducts } from '#/modules/products/catalogCopy.ts';
import { lookupProducts } from '#/modules/products/core.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { atSpots, lotsIn, type Spot, stockRows } from './core.ts';
import { documentDoc, sendDocument } from './moves.ts';
import { nextNumber } from './numbers.ts';
import { queueStock } from './send.ts';

// A place's opening stock from a CSV or Excel file, through core's import: core keeps the file,
// the mapping, the check and the jobs and sends the rows in batches. A batch that checks makes one
// posted receipt per place; sent again with its request id, it makes none.

export const OPENING_STOCK = 'retail:opening_stock';

const REFERENCE = 'retail.import';

export const openingTransfer = {
  type: OPENING_STOCK,
  label: 'Opening stock',
  exportPermission: PERMISSIONS.stockView,
  importPermission: PERMISSIONS.stockPost,
  columns: [
    { key: 'place', label: 'Warehouse or store', aliases: ['branch', 'warehouse', 'агуулах'] },
    { key: 'productCode', label: 'Product code', aliases: ['code', 'код'] },
    { key: 'unit', label: 'Unit', aliases: ['нэгж'] },
    { key: 'quantity', label: 'Quantity', aliases: ['qty', 'тоо'] },
    { key: 'lotNumber', label: 'Lot', aliases: ['lot', 'багц'] },
    { key: 'expiresOn', label: 'Expires on', aliases: ['expiry', 'хугацаа'] },
  ].map((column) => ({ ...column, importable: true, exportable: true, default: true })),
} satisfies z.output<typeof PluginTransfers>[number];

export interface ImportBatch {
  requestId: string;
  importId: string;
  orgId: string;
  userId: string;
  dryRun: boolean;
  rows: { rowNumber: number; values: Record<string, string> }[];
}

type Answer = { rowNumber: number; action: 'create' | 'error'; recordId?: string; error?: string };

interface Line {
  rowNumber: number;
  branchId: string;
  departmentId: string | null;
  productId: string;
  quantity: number;
  lotNumber: string | null;
  expiresAt: Date | null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const sameText = (one: string, other: string) =>
  one.trim().toLocaleLowerCase('mn') === other.trim().toLocaleLowerCase('mn');

/** The places a member may stock: each by its branch code and name. */
const placesFor = async (orgId: string, userId: string) => {
  const rows = await withOrg(orgId, (tx) =>
    tx.query.places.findMany({ where: (place, { ne }) => ne(place.kind, 'gate') }),
  );

  const reach = await reachOf({ orgId, userId });
  const shown = await named(orgId, rows);

  return (text: string) =>
    shown.find(
      (place) =>
        reaches(reach, place.branchId) &&
        ((place.code !== null && sameText(place.code, text)) || sameText(place.name, text)),
    );
};

/** What earlier batches of this import already stocked, by place and product. */
const importedBefore = (orgId: string, importId: string) =>
  withOrg(orgId, async (tx) => {
    const rows = await tx
      .select({
        branchId: stockDocuments.branchId,
        productId: stockLines.productId,
        quantity: stockLines.quantity,
      })
      .from(stockLines)
      .innerJoin(stockDocuments, eq(stockDocuments.id, stockLines.documentId))
      .where(
        and(
          eq(stockDocuments.referenceType, REFERENCE),
          like(stockDocuments.referenceId, `${importId}:%`),
        ),
      );

    const sums = new Map<string, number>();

    for (const row of rows)
      sums.set(
        `${row.branchId}/${row.productId}`,
        (sums.get(`${row.branchId}/${row.productId}`) ?? 0) + row.quantity,
      );

    return sums;
  });

/** Each row checked: the line it makes, or why it cannot. */
const checkRows = async (batch: ImportBatch) => {
  const placeOf = await placesFor(batch.orgId, batch.userId);

  const products = new Map(
    (await listProducts(batch.orgId)).flatMap((product) =>
      product.code ? [[product.code.toLocaleLowerCase(), product] as const] : [],
    ),
  );

  const seen = new Set<string>();

  const checked = batch.rows.map(({ rowNumber, values }): Line | Answer => {
    const error = (message: string): Answer => ({ rowNumber, action: 'error', error: message });
    const place = placeOf(values.place ?? '');
    const product = products.get((values.productCode ?? '').trim().toLocaleLowerCase());
    const quantity = Number((values.quantity ?? '').replaceAll(',', '').trim());
    const lotNumber = (values.lotNumber ?? '').trim() || null;
    const expiresOn = (values.expiresOn ?? '').trim();

    if (!place) return error(`No warehouse or store “${values.place ?? ''}” you work at`);

    if (!product) return error(`No product with code “${values.productCode ?? ''}”`);

    if (values.unit?.trim() && !sameText(values.unit, product.unit))
      return error(
        `${product.code ?? product.name} is kept in ${product.unit}, not ${values.unit}`,
      );

    if (!Number.isFinite(quantity) || quantity <= 0) return error('The quantity is more than 0');

    if (expiresOn && !DAY.test(expiresOn)) return error('An expiry date is YYYY-MM-DD');

    if (expiresOn && !lotNumber) return error('An expiry date goes with its lot');

    const key = `${place.branchId}/${product.id}/${lotNumber ?? ''}`;

    if (seen.has(key)) return error('The same product and lot are on another row of this place');

    seen.add(key);

    return {
      rowNumber,
      branchId: place.branchId,
      departmentId: place.departmentId,
      productId: product.id,
      quantity: Math.round(quantity * 1000) / 1000,
      lotNumber,
      expiresAt: expiresOn ? new Date(`${expiresOn}T00:00:00Z`) : null,
    };
  });

  return checked;
};

const isLine = (row: Line | Answer): row is Line => 'productId' in row;

/** Rows whose product the place holds already: an opening balance goes where there is none. */
const stockedAlready = async (batch: ImportBatch, lines: Line[]) => {
  if (lines.length === 0) return new Set<number>();

  const spots: Spot[] = lines.map((line) => ({
    branchId: line.branchId,
    departmentId: line.departmentId,
  }));

  const inside = atSpots(spots);
  const before = await importedBefore(batch.orgId, batch.importId);
  const held = new Map<string, number>();

  for (const row of await stockRows(
    batch.orgId,
    lines.map((line) => line.productId),
  ))
    if (inside(row) && row.branchId)
      held.set(
        `${row.branchId}/${row.productId}`,
        (held.get(`${row.branchId}/${row.productId}`) ?? 0) + (row.remainder ?? 0),
      );

  return new Set(
    lines
      .filter((line) => {
        const key = `${line.branchId}/${line.productId}`;

        return (held.get(key) ?? 0) - (before.get(key) ?? 0) !== 0;
      })
      .map((line) => line.rowNumber),
  );
};

/** The posted receipt a batch made at a place, if it made one. */
const receiptOf = async (orgId: string, referenceId: string) =>
  withOrg(orgId, async (tx) => {
    const [found] = await tx
      .select({ id: stockDocuments.id })
      .from(stockDocuments)
      .where(
        and(
          eq(stockDocuments.referenceType, REFERENCE),
          eq(stockDocuments.referenceId, referenceId),
        ),
      );

    return found?.id ?? null;
  });

/** One posted receipt of a batch's lines at a place, sent to core after it commits. */
const receive = async (batch: ImportBatch, place: Spot & { branchId: string }, lines: Line[]) => {
  const referenceId = `${batch.importId}:${batch.requestId}:${place.branchId}`;
  const before = await receiptOf(batch.orgId, referenceId);

  if (before) return before;

  const id = await withOrg(batch.orgId, async (tx) => {
    const [made] = await tx
      .insert(stockDocuments)
      .values({
        orgId: batch.orgId,
        number: await nextNumber(tx, batch.orgId, 'receipt'),
        kind: 'receipt',
        status: 'posted',
        branchId: place.branchId,
        departmentId: place.departmentId,
        note: 'Эхний үлдэгдэл',
        referenceType: REFERENCE,
        referenceId,
        createdBy: batch.userId,
        postedBy: batch.userId,
        postedAt: new Date(),
      })
      .returning({ id: stockDocuments.id });

    if (!made) throw new Error('The receipt was not saved');

    await tx.insert(stockLines).values(
      lines.map((line, position) => ({
        orgId: batch.orgId,
        documentId: made.id,
        position,
        productId: line.productId,
        quantity: line.quantity,
        lotNumber: line.lotNumber,
        expiresAt: line.expiresAt,
      })),
    );

    await queueStock(tx, batch.orgId, documentDoc({ kind: 'receipt', id: made.id }));

    return made.id;
  });

  await sendDocument(batch.orgId, id).catch((error: unknown) => {
    logger.warn(
      { err: error, orgId: batch.orgId, documentId: id },
      'opening stock waits for its job',
    );
  });

  return id;
};

/**
 * Checks a batch of opening stock, or, when it is no check, stocks it: one posted receipt per
 * place. Each row answers what it did or why it could not; a check changes nothing.
 */
export const importOpening = async (batch: ImportBatch): Promise<Answer[]> => {
  const checked = await checkRows(batch);
  const lines = checked.filter(isLine);
  const stocked = await stockedAlready(batch, lines);

  const answers = new Map<number, Answer>(
    checked.map((row): [number, Answer] =>
      isLine(row)
        ? [
            row.rowNumber,
            stocked.has(row.rowNumber)
              ? {
                  rowNumber: row.rowNumber,
                  action: 'error',
                  error:
                    'The place has this product in stock: an opening balance goes where there is none',
                }
              : { rowNumber: row.rowNumber, action: 'create' },
          ]
        : [row.rowNumber, row],
    ),
  );

  const good = lines.filter((line) => !stocked.has(line.rowNumber));

  if (batch.dryRun || good.length === 0) return [...answers.values()];

  await inTurn([...Map.groupBy(good, (line) => line.branchId)], async ([branchId, same]) => {
    const id = await receive(
      batch,
      { branchId, departmentId: same[0]?.departmentId ?? null },
      same,
    );

    for (const line of same)
      answers.set(line.rowNumber, { rowNumber: line.rowNumber, action: 'create', recordId: id });
  });

  return [...answers.values()];
};

/** Opening stock as a file has it: every lot each place the member works at holds now. */
export const exportOpening = async ({
  orgId,
  userId,
  cursor,
  limit,
}: {
  orgId: string;
  userId: string;
  cursor: string | null;
  limit: number;
}) => {
  const rows = await withOrg(orgId, (tx) =>
    tx.query.places.findMany({ where: (place, { ne }) => ne(place.kind, 'gate') }),
  );

  const reach = await reachOf({ orgId, userId });
  const kept = rows.filter((row) => reaches(reach, row.branchId));
  const units = await unitsOf(orgId);

  const lots = (
    await lotsIn(
      orgId,
      kept.map((row) => ({ branchId: row.branchId, departmentId: row.departmentId })),
    )
  ).filter((lot) => lot.count > 0);

  const from = Number(cursor ?? 0);
  const page = lots.slice(from, from + limit);

  const products = await lookupProducts(
    orgId,
    page.map((lot) => lot.productId),
  );

  return {
    rows: page.map((lot) => {
      const unit = lot.branchId ? units.get(lot.branchId) : undefined;

      return {
        place: unit?.code ?? unit?.name ?? '',
        productCode: products.get(lot.productId)?.code ?? lot.productId,
        unit: products.get(lot.productId)?.unit ?? '',
        quantity: String(lot.count),
        lotNumber: lot.lotNumber ?? '',
        expiresOn: lot.expiresOn ?? '',
      };
    }),
    cursor: lots.length > from + limit ? String(from + limit) : null,
  };
};
