import type { StockMoveLine } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { PLUGIN } from '#/config.ts';
import { core } from '#/core.ts';
import { dayIn, LOCAL_ZONE } from '#/days.ts';
import { withOrg } from '#/db/client.ts';
import { allPages } from '#/paging.ts';
import { documentWithLines } from './documents.ts';
import { clockVersion, replaceStock, type StockDoc } from './send.ts';

type Document = Awaited<ReturnType<typeof documentWithLines>>;

type Line = Document['lines'][number];

/** A stock document in core: its kind (`receipt`, `transfer`) and its id. */
export const documentDoc = (document: Pick<Document, 'kind' | 'id'>) => ({
  docType: document.kind,
  docId: document.id,
});

/** A place as core's move names it: its branch, and its department when it has one. */
export const spotOf = (branchId: string, departmentId: string | null) => ({
  branchId,
  ...(departmentId ? { departmentId } : {}),
});

/** Goods a document takes out may run short: core refuses it rather than go below what is free. */
const takesStock = (document: Pick<Document, 'kind' | 'lines'>) =>
  document.kind === 'issue' ||
  document.kind === 'transfer' ||
  ((document.kind === 'adjustment' || document.kind === 'correction') &&
    document.lines.some((line) => line.quantity < 0));

const lotOf = (line: Pick<Line, 'lotNumber' | 'expiresAt'>) => ({
  ...(line.lotNumber ? { lotNumber: line.lotNumber } : {}),
  ...(line.expiresAt ? { expiresOn: dayIn(line.expiresAt, LOCAL_ZONE) } : {}),
});

/** A line's change at its place: a count changes stock by what was counted less what was there. */
const changeOf = (kind: Document['kind'], line: Line) => {
  if (kind === 'count') return line.quantity - (line.systemQuantity ?? line.quantity);

  return kind === 'receipt' || kind === 'adjustment' || kind === 'correction'
    ? line.quantity
    : -line.quantity;
};

/** What a posted document moves at its own place, in its department; a draft moves nothing. */
const documentMoves = (document: Document) =>
  document.status === 'posted'
    ? document.lines.flatMap((line): StockMoveLine[] => {
        const count = changeOf(document.kind, line);

        return count === 0
          ? []
          : [
              {
                productId: line.productId,
                ...spotOf(document.branchId, document.departmentId),
                count,
                ...lotOf(line),
              },
            ];
      })
    : [];

/**
 * The goods a transfer took, brought in at its destination in the lots core took them from: every
 * move, page by page. Given what arrived of each product, the lots that expire first come in first.
 */
export const arrivalsOf = async (
  orgId: string,
  doc: StockDoc,
  destination: { branchId: string; departmentId: string | null },
  arrived?: (productId: string) => number,
) => {
  const moves = await allPages((cursor) =>
    core
      .forOrg(orgId)
      .stockMoves.list({ ...doc, source: PLUGIN, limit: 100, cursor })
      .catch(passCoreError('stock')),
  );

  const left = new Map<string, number>();

  return moves
    .filter((move) => move.count < 0)
    .toSorted((one, other) => (one.expiresOn ?? '9999').localeCompare(other.expiresOn ?? '9999'))
    .flatMap((move): StockMoveLine[] => {
      const taken = -move.count;
      const room = arrived ? (left.get(move.productId) ?? arrived(move.productId)) : taken;
      const count = Math.min(taken, room);

      if (arrived) left.set(move.productId, room - count);

      return count > 0
        ? [
            {
              productId: move.productId,
              ...spotOf(destination.branchId, destination.departmentId),
              count,
              ...(move.lotNumber ? { lotNumber: move.lotNumber } : {}),
              ...(move.expiresOn ? { expiresOn: move.expiresOn } : {}),
            },
          ]
        : [];
    });
};

/**
 * Sends a stock document to core as its saved rows make it now, `requireStock` when it takes
 * goods. A transfer goes in two versions: what leaves, then what arrives in the lots core took.
 */
export const sendDocument = async (orgId: string, documentId: string, strict = false) => {
  const { document, version } = await withOrg(orgId, async (tx) => ({
    document: await documentWithLines(tx, documentId),
    version: await clockVersion(tx),
  }));

  const doc = documentDoc(document);
  const date = document.documentDate;
  const out = documentMoves(document);
  const requireStock = strict && takesStock(document);

  await replaceStock(orgId, { ...doc, version, date, lines: out, requireStock });

  if (document.kind !== 'transfer' || out.length === 0 || !document.toBranchId) return;

  const destination = { branchId: document.toBranchId, departmentId: document.toDepartmentId };

  await replaceStock(orgId, {
    ...doc,
    version: version + 1,
    date,
    lines: [...out, ...(await arrivalsOf(orgId, doc, destination))],
  });
};
