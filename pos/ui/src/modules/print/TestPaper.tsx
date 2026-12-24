import { useAtomValue } from 'jotai';
import { useConfig } from '@/hooks/useConfig';
import { formatDate } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { paperAtom } from '@/store/device.store';

const LETTERS = 'АБВГДЕЁЖЗИЙКЛМНОӨПРСТУҮФХЦЧШЩЪЫЬЭЮЯ';

/** What a printer draws across the paper: 72 mm of an 80 mm roll, 48 mm of a 58 mm one. */
const PRINTED = { 80: 72, 58: 48 } as const;

/** Shows whether the printer writes Mongolian, and whether the paper's width is the one picked. */
export const TestPaper = () => {
  const { config, currency } = useConfig();
  const paper = useAtomValue(paperAtom);

  return (
    <div className="receipt-print space-y-2">
      <header className="border-b border-current/15 pb-2 text-center">
        <h1 className="receipt-print__title">Туршилтын баримт</h1>
        <p className="receipt-print__meta">{config.pos.name}</p>
        <p className="receipt-print__meta tabular-nums">{formatDate(new Date())}</p>
      </header>
      <p className="break-all">{LETTERS}</p>
      <p className="break-all">{LETTERS.toLowerCase()}</p>
      <div className="receipt-print__row flex items-center justify-between">
        <p>Жишээ бараа · 2 x {formatMoney(450_000, currency)}</p>
        <p className="receipt-print__value tabular-nums">{formatMoney(900_000, currency)}</p>
      </div>
      <div className="receipt-print__ruler">
        <span>{PRINTED[paper]} мм</span>
      </div>
      <p className="text-center text-2xs">
        {paper} мм цаас. Шугамын хоёр захын зураас бүтэн гарсан бол цаасны өргөн зөв.
      </p>
    </div>
  );
};
