import { Input, useFormat } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { boxesAndPieces } from '@/print/packs.ts';
import { unitOf } from '@/products/units.ts';

/** How a product is counted: its unit, and how many of it make a box. */
export interface Counted {
  unit: string;
  packSize: number | null;
}

/** A unit as it stands after a number: «24 ш», «4 хайрцаг». */
export const useUnitWord = () => {
  const { t } = useTranslation('retail');

  const words = {
    pcs: t('n-pcs', 'pcs'),
    box: t('n-box', 'boxes'),
    pack: t('n-pack', 'packs'),
    bottle: t('n-bottle', 'bottles'),
    kg: t('n-kg', 'kg'),
    g: t('n-g', 'g'),
    l: t('n-l', 'l'),
    ml: t('n-ml', 'ml'),
  };

  return (unit: string) => {
    const known = unitOf(unit);

    return known ? words[known] : unit;
  };
};

/**
 * A quantity in the words a keeper counts it by: «4 хайрцаг 21 ш», «6 хайрцаг», «21 ш». Whole
 * boxes and what is left over, never a bare number that may be read either way.
 */
export const useQuantityText = () => {
  const { number } = useFormat();
  const wordOf = useUnitWord();

  return (quantity: number, { unit, packSize }: Counted) => {
    const { boxes, pieces } = boxesAndPieces(Math.abs(quantity), packSize);

    const text = [
      ...(boxes > 0 ? [`${number(boxes)} ${wordOf('box')}`] : []),
      ...(pieces > 0 || boxes === 0 ? [`${number(pieces)} ${wordOf(unit)}`] : []),
    ].join(' ');

    return quantity < 0 ? `−${text}` : text;
  };
};

/** What boxes come to in the product's unit, for a price of one: «= 48 ш»; else nothing. */
export const useInAllText = () => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const wordOf = useUnitWord();

  return (quantity: number, { unit, packSize }: Counted) =>
    packSize && packSize > 1 && Math.abs(quantity) >= packSize
      ? t('in-all', {
          count: number(quantity),
          unit: wordOf(unit),
          defaultValue: '= {{count}} {{unit}}',
        })
      : '';
};

type Typed = number | '';

const totalOf = ({ boxes, pieces }: { boxes: Typed; pieces: Typed }, packSize: number): Typed =>
  boxes === '' && pieces === ''
    ? ''
    : Math.round((Number(boxes) * packSize + Number(pieces)) * 1000) / 1000;

const splitOf = (value: Typed, packSize: number): { boxes: Typed; pieces: Typed } => {
  if (value === '') return { boxes: '', pieces: '' };

  const { boxes, pieces } = boxesAndPieces(Math.abs(value), packSize);
  const sign = value < 0 ? -1 : 1;

  return {
    boxes: boxes === 0 ? '' : sign * boxes,
    pieces: pieces === 0 && boxes > 0 ? '' : sign * pieces,
  };
};

interface QuantityInputProps {
  value: Typed;
  onChange: (value: Typed) => void;
  counted: Counted | undefined;
  /** What the number is, for a screen reader: «Тоо», «Тоолсон». */
  label: string;
  invalid?: boolean;
  disabled?: boolean;
  /** An act takes stock off with a number below 0. */
  negative?: boolean;
}

/** One number and the word it counts. */
const NumberBox = ({
  value,
  onChange,
  label,
  word,
  scale,
  min,
  invalid,
  disabled,
}: Pick<QuantityInputProps, 'value' | 'onChange' | 'label' | 'invalid' | 'disabled'> & {
  word: string;
  scale: number;
  min: number | undefined;
}) => (
  <span className="flex items-center gap-1.5">
    <Input.Number
      scale={scale}
      min={min}
      disabled={disabled}
      aria-invalid={invalid}
      aria-label={`${label}, ${word}`}
      placeholder="0"
      className="w-16 text-right"
      value={value === '' ? undefined : value}
      onChange={(next) => onChange(next ?? '')}
    />
    <span className="text-xs text-muted-foreground">{word}</span>
  </span>
);

/**
 * How many of a product, said the way it is counted: boxes and the pieces over them for a product
 * with a box, with what they come to; its own unit for one sold singly. The value stays in the
 * product's unit.
 */
export const QuantityInput = ({
  value,
  onChange,
  counted,
  label,
  invalid,
  disabled,
  negative,
}: QuantityInputProps) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const wordOf = useUnitWord();
  const inAllText = useInAllText();
  const packSize = counted?.packSize ?? 0;
  const [typed, setTyped] = useState(() => splitOf(value, packSize));
  const min = negative ? undefined : 0;
  const shared = { label, invalid, disabled, min };

  if (packSize <= 1)
    return (
      <NumberBox
        {...shared}
        value={value}
        onChange={onChange}
        word={wordOf(counted?.unit ?? 'pcs')}
        scale={3}
      />
    );

  // What was typed stays as typed («30 ш» of a box of 24) until the value changes elsewhere.
  const shown = totalOf(typed, packSize) === value ? typed : splitOf(value, packSize);

  const change = (next: { boxes: Typed; pieces: Typed }) => {
    setTyped(next);
    onChange(totalOf(next, packSize));
  };

  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <NumberBox
        {...shared}
        value={shown.boxes}
        onChange={(boxes) => change({ ...shown, boxes })}
        word={wordOf('box')}
        scale={0}
      />
      <NumberBox
        {...shared}
        value={shown.pieces}
        onChange={(pieces) => change({ ...shown, pieces })}
        word={wordOf(counted?.unit ?? 'pcs')}
        scale={3}
      />
      <span className="text-xs text-muted-foreground tabular-nums">
        {(counted && inAllText(Number(value), counted)) ||
          t('box-of', {
            count: number(packSize),
            unit: wordOf(counted?.unit ?? 'pcs'),
            defaultValue: '1 box = {{count}} {{unit}}',
          })}
      </span>
    </span>
  );
};
