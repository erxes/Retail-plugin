import type { Bank, Config, Cover } from '@/lib/types';
import { isBank } from '@/modules/payment/labels';

/** The banks whose terminals settle at this POS's cash-ups: the card types it takes. */
export const settlingBanks = (config: Config, types: string[]): Bank[] =>
  types.filter(isBank).filter((bank) => config.pos.paymentTypes.some((one) => one.type === bank));

/** Whether the bank's terminal has settled on the cash-up: one of its requests was answered. */
export const hasSettled = (cover: Cover, bank: Bank) =>
  (cover.details.find((one) => one.paidType === bank)?.terminalResults ?? []).some((result) =>
    Boolean(result.response?.trim()),
  );

/** The id of a bank's settlement note, for Save to focus the one still missing. */
export const terminalNoteId = (bank: Bank) => `cover-terminal-description-${bank}`;
