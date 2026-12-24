import { useSetAtom } from 'jotai';
import type { ReactNode } from 'react';
import { v4 as uuid } from 'uuid';
import { printJobsAtom } from '@/store/print.store';

/** Prints `content` on a paper of its own, after what waits already. */
export const usePrint = () => {
  const setJobs = useSetAtom(printJobsAtom);

  return (content: ReactNode, again?: string) =>
    setJobs((jobs) => [...jobs, { id: uuid(), content, again }]);
};
