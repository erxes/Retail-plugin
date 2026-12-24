import { atom } from 'jotai';
import type { ReactNode } from 'react';

/** A paper to print. */
export interface PrintJob {
  id: string;
  content: ReactNode;
  /** Whose paper it is and where it can be printed again from, said when it comes to nothing. */
  again?: string;
}

/** What waits to be printed, the first being printed now. */
export const printJobsAtom = atom<PrintJob[]>([]);
