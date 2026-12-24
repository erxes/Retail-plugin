import { getDefaultStore } from 'jotai';
import type { PrintProblem } from '@/device/tillApp';
import { OWN_WAY, paperAtom, printerAtom, tillAppAtom } from '@/store/device.store';

/** The longest a browser may keep its print dialog to itself. */
const DIALOG_MS = 60_000;

/** The browser's own print dialog, until it has the page: an iPad's takes it after `print` returns. */
const printInBrowser = () =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener('afterprint', done);
      resolve();
    };

    const timer = setTimeout(done, DIALOG_MS);

    window.addEventListener('afterprint', done);
    window.print();
  });

/**
 * Prints the page's print view: on the printer picked for this device when the till runs in its app,
 * else through the browser. Answers with what went wrong, or null; it never throws.
 */
export const printView = async (): Promise<PrintProblem | null> => {
  const store = getDefaultStore();
  const app = store.get(tillAppAtom);
  const printer = store.get(printerAtom);

  try {
    if (app)
      return await app.print({
        printer: printer === null || printer === OWN_WAY ? null : printer.id,
        paper: store.get(paperAtom),
      });

    await printInBrowser();

    return null;
  } catch {
    // The app or the browser broke off: the cashier hears it as any other failed print.
    return 'failed';
  }
};
