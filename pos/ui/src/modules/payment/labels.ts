import type { Bank, Config } from '@/lib/types';

/** The banks whose card terminals the till knows, by their payment type's code. */
export const BANKS = ['khaanCard', 'golomtCard', 'TDBCard', 'capitron'] as const satisfies Bank[];

const BANK_LABELS: Record<Bank, string> = {
  khaanCard: 'Хаан банк',
  golomtCard: 'Голомт банк',
  TDBCard: 'ХXБанк',
  capitron: 'Капитрон банк',
};

export const isBank = (type: string): type is Bank => BANKS.some((bank) => bank === type);

/** The payment type an online gateway's choice stands for in the payment dialog. */
export const GATEWAY_PREFIX = 'gateway:';

/** The payment dialog's choice for a coupon's or a gift voucher's code. */
export const CODE_TERM = 'code:';

/** A gift voucher's payment type, as the hub has it (`api/src/db/till.ts`). */
export const GIFT_VOUCHER = 'giftVoucher';

const OWN_LABELS = new Map([
  ['cash', 'Бэлнээр'],
  ['mobile', 'Цахимаар'],
  [GIFT_VOUCHER, 'Ваучер'],
  [CODE_TERM, 'Купон, ваучер'],
]);

/**
 * A payment type's name: the hub's own and the banks by theirs, the POS's by its title, an online
 * gateway's payment by the gateway's name.
 */
export const paymentLabel = (config: Config, type: string) => {
  const own = OWN_LABELS.get(type);

  if (own) return own;

  if (isBank(type)) return BANK_LABELS[type];

  if (type.startsWith(GATEWAY_PREFIX)) {
    const id = type.slice(GATEWAY_PREFIX.length);

    return config.paymentGateways.find((gateway) => gateway.id === id)?.name ?? type;
  }

  return (
    config.pos.paymentTypes.find((one) => one.type === type)?.title ||
    config.paymentGateways.find((gateway) => gateway.key === type)?.name ||
    type
  );
};

/** The order's other payments, one per type with their sum. */
export const paidByType = (paidAmounts: { type: string; amount: number }[]) => {
  const byType = new Map<string, number>();

  for (const one of paidAmounts) byType.set(one.type, (byType.get(one.type) ?? 0) + one.amount);

  return [...byType].map(([type, amount]) => ({ type, amount }));
};
