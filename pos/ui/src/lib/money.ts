const digitsOf = (currency: string) =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;

const symbols: Record<string, string> = { MNT: '₮' };

export const toMajor = (amount: number, currency: string) => amount / 10 ** digitsOf(currency);

export const toMinor = (amount: number, currency: string) =>
  Math.round(amount * 10 ** digitsOf(currency));

export const symbolOf = (currency: string) => symbols[currency] ?? ` ${currency}`;

export const formatMoney = (amount: number, currency: string) =>
  `${toMajor(amount, currency).toLocaleString()}${symbolOf(currency)}`;

export const formatNum = (value: number) => value.toLocaleString();
