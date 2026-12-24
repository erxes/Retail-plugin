import type { PrintJob, PrintProblem } from '@retail/pos-ui/till-app';
import { screen, type WebContents, type WebContentsPrintOptions } from 'electron';
import { log } from './log.ts';
import { marginsOn, sheetFor } from './sheet.ts';
import { forgetSheets, sheetsOf } from './sheets.ts';

/** What Windows lists as printers and prints to no paper: it would ask the cashier for a file. */
const NOT_PAPER = /^microsoft (?:print to pdf|xps document writer)|^(?:fax|факс)$|onenote/i;

/** How long a printer's program may take over a job. */
const ANSWER_WITHIN = 60_000;

/** Why Electron prints nothing when there is no such printer. */
const NO_PRINTER = /no printers available|invalid devicename/i;

/** How long after the start the printers' sheets are asked for: the till opens first. */
const AHEAD_AFTER = 15_000;

/** The printers with paper in them that the computer has now. */
const findPrinters = async (contents: WebContents) =>
  (await contents.getPrintersAsync())
    .filter(({ name }) => !NOT_PAPER.test(name))
    .map(({ name, displayName }) => ({ id: name, name: displayName || name }));

/**
 * The printer asked for, with its sheets when Windows says them. Without one it is the only one
 * there is, whatever the computer's default, or of several the default. Null when it is not there.
 */
const choosePrinter = async (contents: WebContents, asked: string | null) => {
  const printers = await findPrinters(contents);
  const isThere = (name: string) => printers.some(({ id }) => id === name);
  const chosen = asked ?? (printers.length === 1 ? printers[0]?.id : null) ?? null;

  if (printers.length === 0 || (chosen && !isThere(chosen))) return null;

  const sheets = await sheetsOf(chosen);
  const name = sheets?.name ?? chosen;

  if (name && !isThere(name)) {
    // The default is one that prints to a file, or was another when Windows was asked.
    forgetSheets();

    return null;
  }

  return { name, sheets };
};

/** Asks for the printers' sheets, one after another, so no receipt waits for them. */
const askAhead = async (contents: WebContents) => {
  const printers = await findPrinters(contents);
  const names = [...(printers.length > 1 ? [null] : []), ...printers.map(({ id }) => id)];

  await names.reduce<Promise<unknown>>(
    (before, name) => before.then(() => sheetsOf(name)),
    Promise.resolve(),
  );
};

const send = (contents: WebContents, options: WebContentsPrintOptions) =>
  new Promise<PrintProblem | null>((resolve) => {
    const { deviceName: printer } = options;

    const late = setTimeout(() => {
      log.warn('the printer does not answer', { printer });
      resolve('failed');
    }, ANSWER_WITHIN);

    contents.print(options, (printed, reason) => {
      clearTimeout(late);

      if (printed) {
        resolve(null);

        return;
      }

      log.warn('nothing was printed', { printer, reason });
      resolve(NO_PRINTER.test(reason) ? 'no-printer' : 'failed');
    });
  });

const screenHeight = () => {
  const { size, scaleFactor } = screen.getPrimaryDisplay();

  return size.height * scaleFactor;
};

/**
 * Prints the page's print view with no dialog. It names no sheet the printer doesn't have: Chromium
 * would centre the receipt on another, feeding paper empty before it, and leave out what is longer.
 */
const print = async (contents: WebContents, { printer: asked, paper }: PrintJob) => {
  const printer = await choosePrinter(contents, asked);

  if (!printer) return 'no-printer';

  const { name, sheets } = printer;
  const sheet = sheets && sheetFor(sheets, paper);
  const margins = sheet ? marginsOn(sheet, screenHeight()) : '0';

  // For whoever helps a shop whose receipts come out wrong.
  log.info('prints', { printer: name, paper, sheet, margins });

  const css = await contents.insertCSS(`@page { margin: ${margins} !important; }`);

  try {
    return await send(contents, {
      silent: true,
      printBackground: true,
      margins: { marginType: 'none' },
      ...(name && { deviceName: name }),
      ...(sheet && sheet !== sheets.own
        ? { pageSize: { width: sheet.width, height: sheet.height } }
        : { usePrinterDefaultPageSize: true }),
    });
  } finally {
    await contents.removeInsertedCSS(css);
  }
};

/** The page's way to the computer's printers. */
export const createPrinting = (contents: WebContents) => {
  // One job at a time: Chromium drops one that starts while another still goes.
  let last: Promise<unknown> = Promise.resolve();

  setTimeout(() => {
    askAhead(contents).catch((error: unknown) => {
      log.warn('the printers are not known', { err: error });
    });
  }, AHEAD_AFTER);

  return {
    list: () => {
      forgetSheets();

      return findPrinters(contents);
    },
    print: (job: PrintJob): Promise<PrintProblem | null> => {
      const mine = last.then(() =>
        print(contents, job).catch((error: unknown): PrintProblem => {
          log.error('printing failed', { err: error });

          return 'failed';
        }),
      );

      last = mine;

      return mine;
    },
  };
};
