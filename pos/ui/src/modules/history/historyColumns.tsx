import {
  IconCalendar,
  IconCalendarPlus,
  IconCalendarTime,
  IconCircleDot,
  IconCoins,
  IconHash,
  IconTag,
  IconUser,
} from '@tabler/icons-react';
import { RecordTableInlineCell, type RecordTableColumnDef } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { formatDate } from '@/lib/dates';
import { formatNum, toMajor } from '@/lib/money';
import type { OrderRow } from '@/lib/types';
import { HistoryItemAction } from './HistoryItemAction';
import { StatusBadge, TypeBadge } from './OrderBadges';
import {
  column,
  moreColumn,
  NameCell,
  RelativeDateCell,
  TextCell,
  UserCell,
} from '@/modules/records/PagedTable';
import { useHistoryPanel } from './useHistoryPanel';

const NumberCell = ({ order }: { order: OrderRow }) => {
  const [, setPanel] = useHistoryPanel();

  return (
    <NameCell onOpen={() => setPanel({ view: 'detail', id: order.id })}>{order.number}</NameCell>
  );
};

const AmountCell = ({ amount }: { amount: number }) => {
  const { currency } = useConfig();

  return <TextCell>{formatNum(toMajor(amount, currency))}</TextCell>;
};

export const historyColumns: RecordTableColumnDef<OrderRow>[] = [
  moreColumn((order) => <HistoryItemAction order={order} />),
  column('number', 'Дугаар', IconHash, 160, (order) => <NumberCell order={order} />),
  column('status', 'Төлөв', IconCircleDot, 120, (order) => (
    <RecordTableInlineCell>
      <StatusBadge status={order.status} />
    </RecordTableInlineCell>
  )),
  column('totalAmount', 'Дүн', IconCoins, 140, (order) => (
    <AmountCell amount={order.totalAmount} />
  )),
  column('type', 'Төрөл', IconTag, 120, (order) => (
    <RecordTableInlineCell>
      <TypeBadge type={order.type} />
    </RecordTableInlineCell>
  )),
  column('createdAt', 'Үүсгэсэн огноо', IconCalendarPlus, 170, (order) => (
    <RelativeDateCell value={order.createdAt} />
  )),
  column('updatedAt', 'Өөрчилсөн огноо', IconCalendarTime, 170, (order) => (
    <RelativeDateCell value={order.updatedAt} />
  )),
  column('paidAt', 'Төлбөр төлсөн огноо', IconCalendar, 190, (order) => (
    <TextCell muted>{order.paidAt ? formatDate(order.paidAt) : ''}</TextCell>
  )),
  column('user', 'Хэрэглэгч', IconUser, 240, (order) => <UserCell userId={order.userId} />),
];
