import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { STOCK_KINDS, stockDocuments, stockLines } from '#/db/schema.ts';

export const StockDocument = createSelectSchema(stockDocuments).omit({ orgId: true });

const StockLine = createSelectSchema(stockLines).omit({ orgId: true });

export const StockDocumentWithLines = StockDocument.extend({ lines: z.array(StockLine) });

const StockKind = z.enum(STOCK_KINDS);

const Id = z.string().trim().min(1).max(100);

const LineInput = z.object({
  productId: Id,
  quantity: z.number().min(-1e9).max(1e9).multipleOf(0.001),
  unitCost: z.number().min(0).max(1e12).default(0),
  lotNumber: z
    .string()
    .trim()
    .max(100)
    .nullish()
    .transform((value) => value || null),
  expiresAt: z.coerce
    .date()
    .nullish()
    .transform((value) => value ?? null),
});

export type LineRow = Omit<z.infer<typeof LineInput>, 'lotNumber' | 'expiresAt'> &
  Partial<Pick<z.infer<typeof LineInput>, 'lotNumber' | 'expiresAt'>>;

export const DocumentInput = z.object({
  kind: StockKind,
  branchId: Id,
  toBranchId: Id.nullish(),
  /** Who a receipt's goods came from: one of retail's companies. */
  supplierId: Id.nullish().transform((id) => id ?? null),
  documentDate: z.coerce
    .date()
    .nullish()
    .transform((date) => date ?? undefined),
  note: z.string().trim().max(2000).default(''),
  lines: z.array(LineInput).max(1000).default([]),
});

export type DocumentInput = z.infer<typeof DocumentInput>;

export const documentProblem = ({
  kind,
  branchId,
  toBranchId,
  supplierId,
  lines,
}: DocumentInput) => {
  if (kind === 'transfer' && !toBranchId) return 'A transfer needs the branch it goes to';

  if (kind === 'transfer' && toBranchId === branchId) return 'A transfer needs another branch';

  if (kind !== 'transfer' && toBranchId) return 'Only a transfer goes to another branch';

  if (kind !== 'receipt' && supplierId) return 'Only a receipt names its supplier';

  if (
    new Set(lines.map((line) => `${line.productId}/${line.lotNumber ?? ''}`)).size !== lines.length
  )
    return 'A product appears once in a document per lot';

  if (lines.some((line) => line.expiresAt && !line.lotNumber))
    return 'An expiry date goes with its lot number';

  if (kind === 'adjustment' || kind === 'correction')
    return lines.some((line) => line.quantity === 0) ? 'An act changes stock by more than 0' : null;

  if (kind === 'count')
    return lines.some((line) => line.quantity < 0) ? 'A count is 0 or more' : null;

  return lines.some((line) => line.quantity <= 0) ? 'Quantities are more than 0' : null;
};
