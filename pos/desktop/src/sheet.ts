import type { PaperWidth } from '@retail/pos-ui/till-app';

/** A sheet of a printer's, in microns, and what the printer can't reach at its two sides. */
export interface Sheet {
  width: number;
  height: number;
  left: number;
  right: number;
}

/** The sheet a printer was left at, and the rolls it has. */
export interface Sheets {
  own: Sheet;
  rolls: Sheet[];
}

/** What a printer draws on paper of the width, in microns. */
const DRAWN = { 80: 72_000, 58: 48_000 } satisfies Record<PaperWidth, number>;

/** A roll is a sheet this long, and no wider: an office printer's long ones are its banners. */
const ROLL = { height: 1_000_000, width: 120_000 };

/** Windows rounds a sheet's sizes to the hundredth of an inch. */
const ROUNDED = 500;

/**
 * The sheet for a receipt: the printer's roll, where it comes out in one piece however long and is
 * cut where it ends. On a shorter sheet a long one is cut in pieces, and some printers feed a short
 * one's whole sheet. The roll the printer was left at goes first, then the narrowest it fits on;
 * without a roll it is the printer's own sheet.
 */
export const sheetFor = ({ own, rolls }: Sheets, paper: PaperWidth) => {
  const fits = ({ width, height }: Sheet) =>
    height >= ROLL.height && width <= ROLL.width && width + ROUNDED >= DRAWN[paper];

  if (fits(own)) return own;

  return rolls.filter(fits).toSorted((a, b) => a.width - b.width || b.height - a.height)[0] ?? own;
};

/**
 * The page's margins on a sheet, as CSS: at the sides what the printer can't reach, so nothing is
 * cut. Chromium draws a page for Windows no taller than the screen first and lets its content grow
 * by about a pixel of that: 4 mm on a roll and a small screen, left free on the right.
 */
export const marginsOn = ({ height, left, right }: Sheet, screenHeight: number) => {
  const grows = (1.1 * height) / screenHeight;

  return `0 ${((right + grows) / 1000).toFixed(2)}mm 0 ${(left / 1000).toFixed(2)}mm`;
};
