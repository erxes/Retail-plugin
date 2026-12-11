import type { PluginJobDelivery } from '@erxes/core-contract';
import { EBARIMT_JOB } from '#/modules/ebarimt/queue.ts';
import { runEbarimtJob } from '#/modules/ebarimt/send.ts';

interface Job {
  cron?: string;
  run: (job: PluginJobDelivery) => Promise<void>;
}

const JOBS: Record<string, Job> = {
  [EBARIMT_JOB]: { run: runEbarimtJob },
};

export const manifestJobs = Object.entries(JOBS).map(([name, { cron }]) =>
  cron ? { name, cron } : { name },
);

export const runJob = async (job: PluginJobDelivery) => {
  const found = JOBS[job.name];

  if (!found) throw new Error(`No job ${job.name}`);

  await found.run(job);
};
