import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, asc, desc, eq, getTableColumns, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { stockDocuments, stockLines } from '#/db/schema.ts';
import { reads, writes } from '#/orpc.ts';
import { nextNumber, numberOrNoteMatch } from './numbers.ts';
import {
  DocumentInput,
  documentProblem,
  StockDocument,
  StockDocumentWithLines,
  type LineRow,
} from './schemas.ts';

const { orgId: _documentOrg, ...columns } = getTableColumns(stockDocuments);

const { orgId: _lineOrg, ...lineColumns } = getTableColumns(stockLines);

const FILTER_FIELDS = {
  'subject.kind': { type: 'select', expr: stockDocuments.kind },
  'subject.status': { type: 'select', expr: stockDocuments.status },
  'subject.documentDate': { type: 'date', expr: stockDocuments.documentDate },
  'subject.createdBy': { type: 'member', expr: stockDocuments.createdBy },
} satisfies FilterFields;

export const documentErrors = {
  DOCUMENT_POSTED: { status: 409, message: 'A posted document stays as it is' },
};

const checked = (input: DocumentInput) => {
  const problem = documentProblem(input);

  if (problem) throw new ORPCError('BAD_REQUEST', { message: problem });

  return input;
};

const notFound = () => new ORPCError('NOT_FOUND', { message: 'No such stock document' });

export const documentWithLines = async (tx: Tx, id: string) => {
  const [document] = await tx
    .select(columns)
    .from(stockDocuments)
    .where(eq(stockDocuments.id, id))
    .limit(1);

  if (!document) throw notFound();

  const lines = await tx
    .select(lineColumns)
    .from(stockLines)
    .where(eq(stockLines.documentId, id))
    .orderBy(asc(stockLines.position));

  return { ...document, lines };
};

export const insertLines = async (tx: Tx, orgId: string, documentId: string, lines: LineRow[]) => {
  if (lines.length === 0) return;

  await tx
    .insert(stockLines)
    .values(lines.map((line, position) => ({ ...line, position, orgId, documentId })));
};

const list = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'List stock documents, newest first' })
  .input(
    z.object({
      search: z.string().trim().max(200).optional(),
      filter: FilterParam.optional(),
      cursor: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }),
  )
  .output(z.object({ items: z.array(StockDocument), nextCursor: z.string().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const after = input.cursor
      ? sql`(${stockDocuments.createdAt}, ${stockDocuments.id}) < (select created_at, id from ${stockDocuments} where id = ${input.cursor})`
      : undefined;

    const rows = await tx
      .select(columns)
      .from(stockDocuments)
      .where(
        and(
          numberOrNoteMatch(stockDocuments.number, stockDocuments.note, input.search),
          compileFilter(FILTER_FIELDS, input.filter, { me: member.userId }),
          after,
        ),
      )
      .orderBy(desc(stockDocuments.createdAt), desc(stockDocuments.id))
      .limit(input.limit + 1);

    const page = rows.slice(0, input.limit);

    return {
      items: page,
      nextCursor: rows.length > input.limit ? (page.at(-1)?.id ?? null) : null,
    };
  });

const get = reads(PERMISSIONS.stockView)
  .route({ method: 'GET', summary: 'Get one stock document with its lines' })
  .input(z.object({ id: z.string() }))
  .output(StockDocumentWithLines)
  .handler(async ({ input, context: { tx } }) => documentWithLines(tx, input.id));

const create = writes(PERMISSIONS.stockManage)
  .route({ summary: 'Create a draft stock document' })
  .input(DocumentInput)
  .output(StockDocumentWithLines)
  .handler(async ({ input, context: { tx, member } }) => {
    const fields = checked(input);
    const number = await nextNumber(tx, member.orgId, fields.kind);
    const { lines: _lines, ...document } = fields;

    const [created] = await tx
      .insert(stockDocuments)
      .values({ ...document, number, orgId: member.orgId, createdBy: member.userId })
      .returning({ id: stockDocuments.id });

    if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

    await insertLines(tx, member.orgId, created.id, fields.lines);

    return documentWithLines(tx, created.id);
  });

export const lockedDraft = async (tx: Tx, id: string, posted: () => Error) => {
  const [document] = await tx
    .select({ kind: stockDocuments.kind, status: stockDocuments.status })
    .from(stockDocuments)
    .where(eq(stockDocuments.id, id))
    .for('update');

  if (!document) throw notFound();

  if (document.status === 'posted') throw posted();

  return document.kind;
};

const update = writes(PERMISSIONS.stockManage)
  .route({ summary: 'Change a draft stock document and replace its lines; its kind stays' })
  .errors(documentErrors)
  .input(DocumentInput.omit({ kind: true }).extend({ id: z.string() }))
  .output(StockDocumentWithLines)
  .handler(async ({ input: { id, ...input }, context: { tx, member }, errors }) => {
    const kind = await lockedDraft(tx, id, () => errors.DOCUMENT_POSTED());
    const fields = checked({ ...input, kind });
    const { lines: _lines, kind: _kind, ...document } = fields;

    await tx.update(stockDocuments).set(document).where(eq(stockDocuments.id, id));
    await tx.delete(stockLines).where(eq(stockLines.documentId, id));
    await insertLines(tx, member.orgId, id, fields.lines);

    return documentWithLines(tx, id);
  });

const remove = writes(PERMISSIONS.stockManage)
  .route({ summary: 'Delete a draft stock document' })
  .errors(documentErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx }, errors }) => {
    await lockedDraft(tx, input.id, () => errors.DOCUMENT_POSTED());

    await tx.delete(stockDocuments).where(eq(stockDocuments.id, input.id));

    return { id: input.id };
  });

export const documentProcedures = { list, get, create, update, remove };
