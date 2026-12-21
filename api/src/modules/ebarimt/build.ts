import type { EbarimtSettings } from '@erxes/core-contract';
import { dayIn, LOCAL_ZONE } from '#/days.ts';
import type { BUYER_TYPES, PRODUCT_UNITS } from '#/db/schema.ts';

const toTugrik = (minor: number) => Math.round(minor) / 100;

/** Retail's units as a receipt names them; another unit prints as core keeps it. */
const UNIT_NAMES = new Map<string, string>(
  Object.entries({
    pcs: 'ш',
    box: 'хайрцаг',
    pack: 'багц',
    bottle: 'шил',
    kg: 'кг',
    g: 'г',
    l: 'л',
    ml: 'мл',
  } satisfies Record<(typeof PRODUCT_UNITS)[number], string>),
);

const isGs1 = (barcode: string) => {
  if (![8, 12, 13, 14, 18].includes(barcode.length) || !/^\d+$/.test(barcode)) return false;

  const digits = barcode.slice(0, -1).split('').toReversed().map(Number);
  const total = digits.reduce((sum, digit, index) => sum + digit * (index % 2 === 0 ? 3 : 1), 0);

  return (10 - (total % 10)) % 10 === Number(barcode.slice(-1));
};

export interface Buyer {
  buyerType: (typeof BUYER_TYPES)[number];
  customerTin: string | null;
  customerName: string | null;
  /** A person's eBarimt consumer number, 8 digits: their receipt goes to their account. */
  consumerNo?: string | null;
}

export interface KeptLine {
  name: string;
  code: string;
  barcode: string | null;
  /** The product's unit in core: one of retail's, or another a member typed there. */
  unit: string;
  classificationCode: string | null;
  cityTax: boolean;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface ReceiptInput {
  config: Pick<
    EbarimtSettings,
    | 'merchantTin'
    | 'districtCode'
    | 'branchNo'
    | 'posNo'
    | 'vatPercent'
    | 'cityTaxPercent'
    | 'classificationCode'
  >;
  lines: KeptLine[];
  cardAmount: number;
  mobileAmount: number;
  paidAt: Date;
  buyer: Buyer;
  inactiveId: string | null;
  today: Date;
}

const REPORT_MONTH_DAYS = 7;

export const buildReceipt = ({ config, lines, buyer, ...input }: ReceiptInput) => {
  const kept = lines.filter((line) => line.quantity > 0 && line.amount > 0);

  if (kept.length === 0) return null;

  const items = kept.map((line) => {
    const cityTaxPercent = line.cityTax ? config.cityTaxPercent : 0;
    const percent = 100 + config.vatPercent + cityTaxPercent;

    return {
      line,
      vat: Math.round((line.amount * config.vatPercent) / percent),
      cityTax: Math.round((line.amount * cityTaxPercent) / percent),
    };
  });

  const totals = {
    totalAmount: items.reduce((sum, item) => sum + item.line.amount, 0),
    totalVat: items.reduce((sum, item) => sum + item.vat, 0),
    totalCityTax: items.reduce((sum, item) => sum + item.cityTax, 0),
  };

  const card = Math.min(input.cardAmount, totals.totalAmount);
  const transfer = Math.min(input.mobileAmount, totals.totalAmount - card);

  const payments = [
    { code: 'PAYMENT_CARD', amount: card },
    { code: 'BANK_TRANSFER', amount: transfer },
    { code: 'CASH', amount: totals.totalAmount - card - transfer },
  ].filter((payment) => payment.amount > 0);

  const paidOn = dayIn(input.paidAt, LOCAL_ZONE);
  const today = dayIn(input.today, LOCAL_ZONE);

  const earlier =
    buyer.buyerType === 'B2B_RECEIPT' &&
    paidOn.slice(0, 7) !== today.slice(0, 7) &&
    Number(today.slice(8, 10)) <= REPORT_MONTH_DAYS;

  const amounts = {
    totalAmount: toTugrik(totals.totalAmount),
    totalVAT: toTugrik(totals.totalVat),
    totalCityTax: toTugrik(totals.totalCityTax),
  };

  return {
    totals,
    request: {
      ...amounts,
      districtCode: config.districtCode,
      branchNo: config.branchNo,
      merchantTin: config.merchantTin,
      posNo: config.posNo,
      type: buyer.buyerType,
      ...(buyer.customerTin && { customerTin: buyer.customerTin }),
      ...(buyer.consumerNo && { consumerNo: buyer.consumerNo }),
      ...(earlier && { reportMonth: paidOn }),
      ...(input.inactiveId && { inactiveId: input.inactiveId }),
      data: {},
      receipts: [
        {
          ...amounts,
          merchantTin: config.merchantTin,
          taxType: 'VAT_ABLE',
          data: {},
          items: items.map(({ line, vat, cityTax }) => ({
            name: `${line.code} - ${line.name}`,
            barCode: line.barcode ?? '',
            barCodeType: line.barcode && isGs1(line.barcode) ? 'GS1' : 'UNDEFINED',
            classificationCode: line.classificationCode ?? config.classificationCode,
            measureUnit: UNIT_NAMES.get(line.unit) ?? line.unit,
            qty: line.quantity,
            unitPrice: toTugrik(line.unitPrice),
            totalBonus: toTugrik(Math.max(0, line.unitPrice * line.quantity - line.amount)),
            totalVAT: toTugrik(vat),
            totalCityTax: toTugrik(cityTax),
            totalAmount: toTugrik(line.amount),
            data: {},
          })),
        },
      ],
      payments: payments.map((payment) => ({
        code: payment.code,
        exchangeCode: '',
        status: 'PAID',
        paidAmount: toTugrik(payment.amount),
      })),
    },
  };
};
