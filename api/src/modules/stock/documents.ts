import { compileFilter, type FilterFields, FilterParam } from '@erxes/plugin-sdk/filter';
import { ORPCError } from '@orpc/server';
import { and, asc, desc, eq, getTableColumns, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import type { Tx } from '#/db/client.ts';
import { stockDocuments, stockLines } from '#/db/schema.ts';
import { activeCompanyOf } from '#/modules/contacts/companies.ts';
import { checkReach, reachOf, withinReach } from '#/modules/places/access.ts';
import { sellingPlaceOf } from '#/modules/places/places.ts';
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
  'subject.branchId': { type: 'select', expr: stockDocuments.branchId },
  'subject.toBranchId': { type: 'select', expr: stockDocuments.toBranchId },
  'subject.supplierId': { type: 'company', expr: stockDocuments.supplierId },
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

/** The departments a document moves stock in: its places' now, kept on it from then on. */
const departmentsOf = async (tx: Tx, input: Pick<DocumentInput, 'branchId' | 'toBranchId'>) => ({
  departmentId: (await sellingPlaceOf(tx, input.branchId)).departmentId,
  toDepartmentId: input.toBranchId
    ? (await sellingPlaceOf(tx, input.toBranchId)).departmentId
    : null,
});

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

const insertLines = async (tx: Tx, orgId: string, documentId: string, lines: LineRow[]) => {
  if (lines.length === 0) return;

  await tx
    .insert(stockLines)
    .values(lines.map((line, position) => ({ ...line, position, orgId, documentId })));
};

const list = reads(PERMISSIONS.stockView)
  .route({
    method: 'GET',
    summary: 'List the stock documents of the places the member works at, newest first',
  })
  .input(
    z.object({
      branchId: z.string().optional(),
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

    const reach = await reachOf(member);

    const rows = await tx
      .select(columns)
      .from(stockDocuments)
      .where(
        and(
          withinReach(reach, stockDocuments.branchId, stockDocuments.toBranchId),
          input.branchId
            ? or(
                eq(stockDocuments.branchId, input.branchId),
                eq(stockDocuments.toBranchId, input.branchId),
              )
            : undefined,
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
  .handler(async ({ input, context: { tx, member } }) => {
    const document = await documentWithLines(tx, input.id);

    await checkReach(member, document.branchId, document.toBranchId);

    return document;
  });

const create = writes(PERMISSIONS.stockManage)
  .route({ summary: 'Create a draft stock document' })
  .input(DocumentInput)
  .output(StockDocumentWithLines)
  .handler(async ({ input, context: { tx, member } }) => {
    const fields = checked(input);

    if (fields.kind === 'correction')
      throw new ORPCError('BAD_REQUEST', {
        message: 'A correction is made from the document it sets right',
      });

    await checkReach(member, fields.branchId, fields.toBranchId);

    if (fields.supplierId) await activeCompanyOf(tx, fields.supplierId);

    const departments = await departmentsOf(tx, fields);
    const number = await nextNumber(tx, member.orgId, fields.kind);
    const { lines: _lines, ...document } = fields;

    const [created] = await tx
      .insert(stockDocuments)
      .values({
        ...document,
        ...departments,
        number,
        orgId: member.orgId,
        createdBy: member.userId,
      })
      .returning({ id: stockDocuments.id });

    if (!created) throw new ORPCError('INTERNAL_SERVER_ERROR');

    await insertLines(tx, member.orgId, created.id, fields.lines);

    return documentWithLines(tx, created.id);
  });

export const lockedDraft = async (tx: Tx, id: string, posted: () => Error) => {
  const [document] = await tx
    .select({
      kind: stockDocuments.kind,
      status: stockDocuments.status,
      branchId: stockDocuments.branchId,
      toBranchId: stockDocuments.toBranchId,
    })
    .from(stockDocuments)
    .where(eq(stockDocuments.id, id))
    .for('update');

  if (!document) throw notFound();

  if (document.status === 'posted') throw posted();

  return document;
};

const update = writes(PERMISSIONS.stockManage)
  .route({ summary: 'Change a draft stock document and replace its lines; its kind stays' })
  .errors(documentErrors)
  .input(DocumentInput.omit({ kind: true }).extend({ id: z.string() }))
  .output(StockDocumentWithLines)
  .handler(async ({ input: { id, ...input }, context: { tx, member }, errors }) => {
    const draft = await lockedDraft(tx, id, () => errors.DOCUMENT_POSTED());
    const fields = checked({ ...input, kind: draft.kind });
    const { lines: _lines, kind: _kind, ...document } = fields;

    await checkReach(member, draft.branchId, draft.toBranchId, fields.branchId, fields.toBranchId);

    if (fields.supplierId) await activeCompanyOf(tx, fields.supplierId);

    await tx
      .update(stockDocuments)
      .set({ ...document, ...(await departmentsOf(tx, fields)) })
      .where(eq(stockDocuments.id, id));
    await tx.delete(stockLines).where(eq(stockLines.documentId, id));
    await insertLines(tx, member.orgId, id, fields.lines);

    return documentWithLines(tx, id);
  });

const remove = writes(PERMISSIONS.stockManage)
  .route({ summary: 'Delete a draft stock document' })
  .errors(documentErrors)
  .input(z.object({ id: z.string() }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx, member }, errors }) => {
    const draft = await lockedDraft(tx, input.id, () => errors.DOCUMENT_POSTED());

    await checkReach(member, draft.branchId, draft.toBranchId);

    await tx.delete(stockDocuments).where(eq(stockDocuments.id, input.id));

    return { id: input.id };
  });

export const documentProcedures = { list, get, create, update, remove };
