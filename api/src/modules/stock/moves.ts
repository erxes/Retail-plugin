import type { StockMoveLine } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { dayIn, LOCAL_ZONE } from '#/days.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { leavesOf } from '#/modules/places/leaves.ts';
import { core } from '#/core.ts';
import { PLUGIN } from '#/config.ts';
import { documentWithLines } from './documents.ts';
import { clockVersion, replaceStock } from './send.ts';

type Document = Awaited<ReturnType<typeof documentWithLines>>;

type Line = Document['lines'][number];

/** A stock document in core: its kind (`receipt`, `transfer`) and its id. */
export const documentDoc = (document: Pick<Document, 'kind' | 'id'>) => ({
  docType: document.kind,
  docId: document.id,
});

/** Goods a document takes out may run short: core refuses it rather than go below what is free. */
const takesStock = (document: Pick<Document, 'kind' | 'lines'>) =>
  document.kind === 'issue' ||
  document.kind === 'transfer' ||
  (document.kind === 'adjustment' && document.lines.some((line) => line.quantity < 0));

const lotOf = (line: Pick<Line, 'lotNumber' | 'expiresAt'>) => ({
  ...(line.lotNumber ? { lotNumber: line.lotNumber } : {}),
  ...(line.expiresAt ? { expiresOn: dayIn(line.expiresAt, LOCAL_ZONE) } : {}),
});

/** A line's change at its place: a count changes stock by what was counted less what was there. */
const changeOf = (kind: Document['kind'], line: Line) => {
  if (kind === 'count') return line.quantity - (line.systemQuantity ?? line.quantity);

  return kind === 'receipt' || kind === 'adjustment' ? line.quantity : -line.quantity;
};

/**
 * What a document moves at its own branch, and where its goods come in: a receipt's land at each
 * product's gate when the branch is a warehouse. A draft moves nothing.
 */
const documentMoves = async (tx: Tx, document: Document) => {
  if (document.status !== 'posted') return { out: [], landing: () => document.branchId };

  const productIds = document.lines.map((line) => line.productId);
  const incoming = document.toBranchId ?? document.branchId;

  const landing =
    document.kind === 'receipt' || document.kind === 'transfer'
      ? await leavesOf(tx, incoming, productIds)
      : () => incoming;

  const out = document.lines.flatMap((line): StockMoveLine[] => {
    const count = changeOf(document.kind, line);

    if (count === 0) return [];

    const branchId = document.kind === 'receipt' ? landing(line.productId) : document.branchId;

    return [{ productId: line.productId, branchId, count, ...lotOf(line) }];
  });

  return { out, landing };
};

/** The goods a transfer took, brought in at the destination with the lots core took them from. */
const arrivals = async (
  orgId: string,
  doc: ReturnType<typeof documentDoc>,
  landing: (productId: string) => string,
) => {
  const { data } = await core
    .forOrg(orgId)
    .stockMoves.list({ ...doc, source: PLUGIN, limit: 100 })
    .catch(passCoreError('stock'));

  return data
    .filter((move) => move.count < 0)
    .map((move): StockMoveLine => ({
      productId: move.productId,
      branchId: landing(move.productId),
      count: -move.count,
      ...(move.lotNumber ? { lotNumber: move.lotNumber } : {}),
      ...(move.expiresOn ? { expiresOn: move.expiresOn } : {}),
    }));
};

/**
 * Sends a stock document to core as its saved rows make it now, `requireStock` when it takes
 * goods. A transfer goes in two versions: what leaves, then what arrives in the lots core took.
 */
export const sendDocument = async (orgId: string, documentId: string, strict = false) => {
  const { document, version, moves } = await withOrg(orgId, async (tx) => {
    const found = await documentWithLines(tx, documentId);

    return {
      document: found,
      version: await clockVersion(tx),
      moves: await documentMoves(tx, found),
    };
  });

  const doc = documentDoc(document);
  const date = document.documentDate;
  const requireStock = strict && takesStock(document);

  await replaceStock(orgId, { ...doc, version, date, lines: moves.out, requireStock });

  if (document.kind !== 'transfer' || moves.out.length === 0) return;

  await replaceStock(orgId, {
    ...doc,
    version: version + 1,
    date,
    lines: [...moves.out, ...(await arrivals(orgId, doc, moves.landing))],
  });
};
