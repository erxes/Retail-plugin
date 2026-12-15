import type { OrderStatus, OrderType } from './types';

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  take: 'Авч явах',
  save: 'Хадгалах',
  delivery: 'Хүргэлтээр',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new: 'Шинэ',
  pending: 'Хүлээгдэж буй',
  complete: 'Дууссан',
  return: 'Буцаагдсан',
};
