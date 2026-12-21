import type { PluginJobDelivery } from '@erxes/core-contract';
import { logger } from '#/logger.ts';
import { EBARIMT_JOB } from '#/modules/ebarimt/queue.ts';
import { runEbarimtJob } from '#/modules/ebarimt/send.ts';
import { isOrderDoc, sendOrderStock } from '#/modules/selling/sync.ts';
import { sendDocument } from '#/modules/stock/moves.ts';
import { STOCK_JOB, StockDoc } from '#/modules/stock/send.ts';

/** Sends a record's stock to core as it is saved now: what its commit could not, or a check. */
const runStockJob = async (job: PluginJobDelivery) => {
  const doc = StockDoc.safeParse(job.payload);

  if (!doc.success) {
    logger.error({ jobId: job.jobId, payload: job.payload }, 'stock job payload invalid');

    return;
  }

  if (isOrderDoc(doc.data.docType)) await sendOrderStock(job.orgId, doc.data);
  else await sendDocument(job.orgId, doc.data.docId);
};

interface Job {
  cron?: string;
  run: (job: PluginJobDelivery) => Promise<void>;
}

const JOBS: Record<string, Job> = {
  [EBARIMT_JOB]: { run: runEbarimtJob },
  [STOCK_JOB]: { run: runStockJob },
};

export const manifestJobs = Object.entries(JOBS).map(([name, { cron }]) =>
  cron ? { name, cron } : { name },
);

export const runJob = async (job: PluginJobDelivery) => {
  const found = JOBS[job.name];

  if (!found) throw new Error(`No job ${job.name}`);

  await found.run(job);
};
