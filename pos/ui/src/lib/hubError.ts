import { ORPCError } from '@orpc/client';
import { getDefaultStore } from 'jotai';
import { onTillAtom } from '@/store/device.store';

const NO_ANSWER = 'Касс хариу өгсөнгүй. Дахин оролдоод болохгүй бол аппыг хаагаад дахин нээнэ үү.';

const NO_ANSWER_THERE = 'Кассын компьютер хариу өгсөнгүй. Сүлжээгээ шалгаад дахин оролдоно уу.';

const BROKE = 'Касс дээр алдаа гарлаа. Дахин оролдоно уу.';

/** What oRPC says when the hub breaks down on a call. */
const BROKEN = 'Internal server error';

/**
 * Why a call to the hub failed, in words for the cashier. What the hub refused it says itself. That
 * it can't be reached only the browser says, in English and each in its own way, so every such call
 * says this instead; what the browser or the app said is the `cause`.
 */
export const wordHubError = (error: unknown) => {
  if (!(error instanceof ORPCError))
    return new Error(getDefaultStore().get(onTillAtom) ? NO_ANSWER : NO_ANSWER_THERE, {
      cause: error,
    });

  return error.message === BROKEN
    ? new ORPCError(error.code, { message: BROKE, cause: error })
    : error;
};

/**
 * What stopped the hub, for whoever helps: its own words, or the app's. A browser has none: its
 * `TypeError` says no more than that nothing answered.
 */
export const whyHubStopped = (error: Error | null) => {
  if (error instanceof ORPCError) return error.message;

  return error?.cause instanceof Error && !(error.cause instanceof TypeError)
    ? error.cause.message
    : null;
};
