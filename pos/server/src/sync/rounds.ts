import { connectedPoses, pullChanged, savePos } from '#/configs/stored.ts';
import { reopenSentBack } from '#/covers/reopen.ts';
import { sendLeft } from '#/ebarimt/send.ts';
import { logger } from '#/logger.ts';
import { refreshStock } from '#/remainders/remainders.ts';
import { pushOutbox, waitAgain } from './push.ts';

type Connected = Awaited<ReturnType<typeof connectedPoses>>[number];

const PUSH_EVERY = 30_000;

/** How often the hub asks erxes whether a POS's config changed: a cheap question. */
const CHECK_EVERY = 30_000;

/** How often each POS's stock is fetched again from retail. */
const STOCK_EVERY = 60_000;

const PULL_EVERY = 60 * 60_000;

const waits = (error: unknown, job: string, posId?: string) => {
  logger.warn({ err: error, job, posId }, 'sync waits for the next round');
};

/** Runs `run` for each connected POS: one whose turn failed holds no other back. */
const eachPos = (job: string, run: (pos: Connected) => Promise<unknown>) => async () => {
  const all = await connectedPoses();

  await Promise.all(
    all.map((pos) => run(pos).catch((error: unknown) => waits(error, job, pos.posId))),
  );
};

/**
 * A job done every `ms`, one round at a time: a round still going when the next is due skips it, so a
 * slow push or pull never runs twice at once. What failed waits for the next round. `now` does one at
 * once; `stop` ends the job, once a round still going is over.
 */
const every = (ms: number, job: string, round: () => Promise<unknown>) => {
  let running: Promise<void> | undefined;

  const now = () => {
    running ??= round()
      .then(
        () => undefined,
        (error: unknown) => waits(error, job),
      )
      .finally(() => {
        running = undefined;
      });
  };

  const timer = setInterval(now, ms);

  return {
    now,
    stop: async () => {
      clearInterval(timer);
      await running;
    },
  };
};

/**
 * Pulls the config whether it changed or not, for what erxes counts no revision for (core's
 * categories, rates and gateways), opens the cash-ups erxes sent back, and has the orders and
 * cash-ups it refused sent again: what refused them may have passed.
 */
const pullWhole = async (pos: Connected) => {
  await waitAgain(pos.posId);
  await savePos(pos);
  await reopenSentBack(pos);
};

/**
 * Keeps each POS in step with its retail: pushes its outbox and asks for its config's revision
 * every 30 s, fetches its stock every minute and pulls it whole every hour. Tax receipts a hub that
 * stopped left behind go at once, and every 30 s. What it answers ends it all, once a receipt on its
 * way has its answer; the rest is asked again by the next hub as it is.
 */
export const startSync = () => {
  let over = false;

  const receipts = every(PUSH_EVERY, 'receipts', () => sendLeft({ isOver: () => over }));

  const jobs = [
    every(PUSH_EVERY, 'push', eachPos('push', pushOutbox)),
    every(CHECK_EVERY, 'config', eachPos('config', pullChanged)),
    every(STOCK_EVERY, 'stock', eachPos('stock', refreshStock)),
    every(PULL_EVERY, 'pull', eachPos('pull', pullWhole)),
  ];

  receipts.now();

  return async () => {
    over = true;

    for (const job of jobs) void job.stop();

    await receipts.stop();
  };
};
