import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { config } from './config.ts';
import { log } from './log.ts';

// What sheets a printer has. A receipt printer's program lists a roll among them, `80 x 3276 mm`: on
// it a receipt comes out in one piece and is cut where it ends, whatever sheet the printer was left
// at. Electron can't tell them, so Windows is asked, through its own PowerShell. Only the long ones
// are asked for: a printer may have a hundred others, and each takes a while.
//
// A roll counts when the printer gives it asked as Chromium asks: by its width and length, its own
// sheet still named. One that stays at its own sheet would lose what of a receipt is longer.

const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$printer = New-Object System.Drawing.Printing.PrinterSettings
if ($env:PRINTER) { $printer.PrinterName = $env:PRINTER }
$page = $printer.DefaultPageSettings
function Sheet {
  $area = $page.PrintableArea
  @{ width = $page.PaperSize.Width; height = $page.PaperSize.Height; left = $area.X; drawn = $area.Width }
}
$own = Sheet
$named = $page.PaperSize.RawKind
$rolls = @($printer.PaperSizes | Where-Object { $_.Height -gt 3900 } | ForEach-Object {
  $page.PaperSize = New-Object System.Drawing.Printing.PaperSize -ArgumentList '', $_.Width, $_.Height
  $page.PaperSize.RawKind = $named
  if ($page.PrintableArea.Height -gt 3900) { Sheet }
})
$answer = ConvertTo-Json -Compress -Depth 3 @{ name = $printer.PrinterName; own = $own; rolls = $rolls }
[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($answer))
`;

const ANSWER_WITHIN = 15_000;

/** How long to go without an answer before asking again. */
const AGAIN_AFTER = 10 * 60_000;

/** Windows counts in hundredths of an inch. */
const MICRONS = 254;

const Sheet = z
  .object({ width: z.number(), height: z.number(), left: z.number(), drawn: z.number() })
  .transform(({ width, height, left, drawn }) => ({
    width: width * MICRONS,
    height: height * MICRONS,
    left: left * MICRONS,
    right: Math.max(0, width - left - drawn) * MICRONS,
  }));

/** A printer by its name in Windows, the sheet it is set to and the rolls it has. */
const Printer = z.object({ name: z.string(), own: Sheet, rolls: z.array(Sheet) });

const askWindows = async (printer: string | null) => {
  const powershell = join(
    config.env.SystemRoot ?? String.raw`C:\Windows`,
    String.raw`System32\WindowsPowerShell\v1.0\powershell.exe`,
  );

  const { stdout } = await promisify(execFile)(
    powershell,
    ['-NoProfile', '-NonInteractive', '-Command', SCRIPT],
    { env: { ...config.env, PRINTER: printer ?? '' }, timeout: ANSWER_WITHIN, windowsHide: true },
  );

  // In base64, as a printer's name may be in Cyrillic and a console keeps its own letters.
  return Printer.parse(JSON.parse(Buffer.from(stdout, 'base64').toString()));
};

const known = new Map<string | null, Promise<z.infer<typeof Printer> | null>>();

/** A printer's sheets, the default printer's for null; null when Windows does not say. */
export const sheetsOf = (printer: string | null) => {
  if (process.platform !== 'win32') return Promise.resolve(null);

  const asked =
    known.get(printer) ??
    askWindows(printer).catch((error: unknown) => {
      log.warn('the printer’s sheets are not known: it prints on its own', { err: error, printer });
      setTimeout(() => known.delete(printer), AGAIN_AFTER);

      return null;
    });

  known.set(printer, asked);

  return asked;
};

/** Asks again the next time: a printer may have been added, or another made the default. */
export const forgetSheets = () => known.clear();
