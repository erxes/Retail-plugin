import { describe, expect, it } from 'vite-plus/test';
import { marginsOn, sheetFor, type Sheet } from '../sheet.ts';

/** A sheet as Windows gives it: in hundredths of an inch, rounded. */
const sheet = (width: number, height: number, sides = 0): Sheet => ({
  width: Math.round(width / 0.254) * 254,
  height: Math.round(height / 0.254) * 254,
  left: sides * 1000,
  right: sides * 1000,
});

const A4 = sheet(210, 297);

describe('the sheet for a receipt', () => {
  it('is the printer’s roll, whatever sheet the printer was left at', () => {
    const rolls = [sheet(80, 3276)];

    expect(sheetFor({ own: sheet(80, 297), rolls }, 80)).toEqual(sheet(80, 3276));
    expect(sheetFor({ own: A4, rolls }, 58)).toEqual(sheet(80, 3276));
  });

  it('is the narrowest roll it fits on', () => {
    const printer = { own: A4, rolls: [sheet(80, 3276), sheet(72.1, 3276), sheet(48, 3276)] };

    expect(sheetFor(printer, 80)).toEqual(sheet(72.1, 3276));
    expect(sheetFor(printer, 58)).toEqual(sheet(48, 3276));
  });

  it('is the roll the printer was left at before another', () => {
    const printer = { own: sheet(80, 2000), rolls: [sheet(72.1, 3276), sheet(80, 2000)] };

    expect(sheetFor(printer, 80)).toEqual(sheet(80, 2000));
  });

  it('is the printer’s own when it fits on no roll', () => {
    expect(sheetFor({ own: A4, rolls: [] }, 80)).toEqual(A4);
    expect(sheetFor({ own: sheet(80, 297), rolls: [sheet(48, 3276)] }, 80)).toEqual(sheet(80, 297));
  });

  it('is never the banner of an office printer', () => {
    expect(sheetFor({ own: A4, rolls: [sheet(210, 1200)] }, 80)).toEqual(A4);
  });
});

describe('the margins of a receipt', () => {
  it('keep it off what the printer can’t reach', () => {
    expect(marginsOn(sheet(80, 210, 4), 1080)).toBe('0 4.21mm 0 4.00mm');
  });

  it('leave a roll the room it grows by on a small screen', () => {
    expect(marginsOn(sheet(72.1, 3276), 768)).toBe('0 4.69mm 0 0.00mm');
  });
});
