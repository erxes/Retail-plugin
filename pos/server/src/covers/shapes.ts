import { CoverDetail, TerminalResult } from '@retail/api/pos-client';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { covers } from '#/db/schema.ts';
import { Amount } from '#/orders/shapes.ts';

const Id = z.string().trim().min(1).max(100);

/**
 * The banks whose card terminals settle at a cash-up, by the payment type's code the POS gives
 * each in erxes, as the old client knew them.
 */
export const BANK_CARD_TYPES = ['golomtCard', 'khaanCard', 'TDBCard', 'capitron'] as const;

/** What the cashier counted of one payment type: the cash by its notes, any other as a total. */
const Counted = z.object({
  paidType: CoverDetail.shape.paidType,
  counted: Amount.default(0),
  paidSummary: CoverDetail.shape.paidSummary,
});

/**
 * What the cashier typed on a cash-up. Its dates and what its orders took are the hub's own
 * (`fetchAmounts`), so a till can't make them up.
 */
export const CoverInput = z.object({
  id: Id,
  description: z.string().trim().max(2000).nullish(),
  details: z.array(Counted).max(50).default([]),
});

/**
 * A settlement asked of a bank's terminal. Without `response` it books the request before the
 * terminal is called; with it, it keeps what the terminal answered.
 */
export const TerminalInput = z.object({
  id: Id,
  resultId: TerminalResult.shape.id,
  bank: z.enum(BANK_CARD_TYPES),
  response: TerminalResult.shape.response.nullable(),
});

/** A cash-up as the hub keeps it. */
export const CoverRow = createSelectSchema(covers, { details: z.array(CoverDetail) });

export type CoverRow = z.infer<typeof CoverRow>;
