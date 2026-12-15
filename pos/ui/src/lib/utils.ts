export const initialsOf = (value: string) =>
  value
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || '?';

export const orderSequence = (number: string) => number.split('_')[1] ?? number;

export const shortNumber = (number: string) => `#${orderSequence(number)}`;
