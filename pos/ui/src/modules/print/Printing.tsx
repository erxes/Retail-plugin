import { useAtom, useAtomValue } from 'jotai';
import { useEffect, useEffectEvent, useRef } from 'react';
import { createPortal } from 'react-dom';
import { printerUnknownAtom, tillAppAtom } from '@/store/device.store';
import { type PrintJob, printJobsAtom } from '@/store/print.store';
import { PrinterChooser } from './PrinterChooser';
import { tellNotPrinted, tellProblem } from './printProblems';
import { printView } from './printView';

const IMAGE_WAIT_MS = 1000;

const imagesLoaded = async (root: HTMLElement | null) => {
  const loading = [...(root?.querySelectorAll('img') ?? [])]
    .filter((image) => !image.complete)
    .map((image) => image.decode().catch(() => undefined));

  await Promise.race([
    Promise.all(loading),
    new Promise((resolve) => setTimeout(resolve, IMAGE_WAIT_MS)),
  ]);
};

/** The page's print view while it prints: nothing else of the page is on the paper. */
const PrintPortal = ({ job, onDone }: { job: PrintJob; onDone: () => void }) => {
  const done = useEffectEvent(onDone);
  const root = useRef<HTMLDivElement>(null);
  const printed = useRef(false);

  useEffect(() => {
    if (printed.current) return;

    printed.current = true;

    const print = async () => {
      await imagesLoaded(root.current);

      const problem = await printView();

      if (problem) tellProblem(problem, job.again);

      done();
    };

    void print();
  }, [job]);

  return createPortal(
    <div ref={root} className="print-portal">
      {job.content}
    </div>,
    document.body,
  );
};

/**
 * Prints what waits, one paper at a time, so two receipts never come out as one. The till goes on
 * meanwhile, however long the printer takes to answer. While no printer is known, it asks which.
 */
export const Printing = () => {
  const app = useAtomValue(tillAppAtom);
  const printerUnknown = useAtomValue(printerUnknownAtom);
  const [jobs, setJobs] = useAtom(printJobsAtom);
  const [job] = jobs;

  // What was still to print when a cashier signed out is not the next one's.
  useEffect(() => () => setJobs([]), [setJobs]);

  if (!job) return null;

  const done = () => setJobs((waiting) => waiting.filter((one) => one.id !== job.id));

  if (app && printerUnknown)
    return (
      <PrinterChooser
        app={app}
        onClose={() => {
          tellNotPrinted(job.again);
          done();
        }}
      />
    );

  return <PrintPortal key={job.id} job={job} onDone={done} />;
};
