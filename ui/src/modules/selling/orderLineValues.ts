import { fromAmountInput, toAmountInput } from 'erxes-ui';
import { CURRENCY } from '~/components/currency.ts';
import type { Order } from './useOrders.ts';

export interface LineValues {
  productId: string;
  quantity: number | '';
  discount: string;
}

export const EMPTY_LINE: LineValues = { productId: '', quantity: '', discount: '' };

export const linesOf = (order?: Order): LineValues[] =>
  order
    ? order.lines.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        discount: line.discount ? toAmountInput(line.discount, order.currency) : '',
      }))
    : [EMPTY_LINE];

/** A line left as it came is no line; one half filled is not saved without a word. */
export const isEmpty = (line: LineValues | undefined) =>
  !line || (!line.productId && line.quantity === '' && line.discount === '');

export const discountOf = (line: Pick<LineValues, 'discount'>) =>
  line.discount === '' ? 0 : fromAmountInput(line.discount, CURRENCY);

export const linesInput = (lines: LineValues[]) =>
  lines
    .filter((line) => !isEmpty(line))
    .map((line) => ({
      productId: line.productId,
      quantity: Number(line.quantity),
      discount: discountOf(line),
    }));
