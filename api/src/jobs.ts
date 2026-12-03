import type { PluginJobDelivery } from '@erxes/core-contract';
import { SYNC_JOB } from '#/modules/stock/post.ts';
import { syncStock } from '#/modules/stock/sync.ts';

interface Job {
  cron?: string;
  run: (job: PluginJobDelivery) => Promise<void>;
}

const JOBS: Record<string, Job> = {
  [SYNC_JOB]: { run: syncStock },
};

export const manifestJobs = Object.entries(JOBS).map(([name, { cron }]) =>
  cron ? { name, cron } : { name },
);

export const runJob = async (job: PluginJobDelivery) => {
  const found = JOBS[job.name];

  if (!found) throw new Error(`No job ${job.name}`);

  await found.run(job);
};
