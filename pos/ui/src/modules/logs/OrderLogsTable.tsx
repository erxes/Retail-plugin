import {
  IconCircleDot,
  IconClock,
  IconFileDiff,
  IconHash,
  IconHistory,
  IconStack2,
  IconUser,
} from '@tabler/icons-react';
import { RecordTableInlineCell, type RecordTableColumnDef } from 'erxes-ui';
import {
  column,
  ListEmpty,
  moreColumn,
  NameCell,
  PagedTable,
  type Paging,
  PersonCell,
  RelativeDateCell,
  TextCell,
} from '@/modules/records/PagedTable';
import { ActionBadge, SourceBadge } from './LogBadge';
import { OrderLogItemAction } from './OrderLogItemAction';
import { changeSummary, logTarget, type OrderLog } from './orderLogUtils';
import { useLogFormat } from './useUserLabel';

type RowHandlers = {
  onOpen: (id: string) => void;
  onOpenOrder: (orderId: string) => void;
  userLabel: (userId: string) => string;
};

const ChangesCell = ({ log }: { log: OrderLog }) => {
  const format = useLogFormat();

  return <TextCell muted>{changeSummary(log, format)}</TextCell>;
};

const columnsOf = ({
  onOpen,
  onOpenOrder,
  userLabel,
}: RowHandlers): RecordTableColumnDef<OrderLog>[] => [
  moreColumn((log) => <OrderLogItemAction log={log} onOpen={onOpen} onOpenOrder={onOpenOrder} />),
  column('target', 'Объект', IconHash, 190, (log) => (
    <NameCell onOpen={() => onOpen(log.id)}>{logTarget(log)}</NameCell>
  )),
  column('occurredAt', 'Хэзээ', IconClock, 170, (log) => (
    <RelativeDateCell value={log.occurredAt} />
  )),
  column('source', 'Эх үүсвэр', IconStack2, 130, (log) => (
    <RecordTableInlineCell>
      <SourceBadge log={log} />
    </RecordTableInlineCell>
  )),
  column('action', 'Үйлдэл', IconCircleDot, 130, (log) => (
    <RecordTableInlineCell>
      <ActionBadge log={log} />
    </RecordTableInlineCell>
  )),
  column('user', 'Хэрэглэгч', IconUser, 230, (log) => <PersonCell name={userLabel(log.userId)} />),
  column('changes', 'Өөрчлөлт', IconFileDiff, 300, (log) => <ChangesCell log={log} />),
];

export const OrderLogsTable = ({
  logs,
  paging,
  error,
  ...handlers
}: RowHandlers & {
  logs: OrderLog[];
  paging: Paging;
  error: string | undefined;
}) => (
  <PagedTable
    tableId="pos_order_logs"
    columns={columnsOf(handlers)}
    rows={logs}
    paging={paging}
    stickyColumns={['more', 'target']}
    empty={
      <ListEmpty
        icon={IconHistory}
        title="Өөрчлөлтийн лог олдсонгүй"
        description={
          <span role={error ? 'alert' : undefined}>
            {error ?? 'Шүүлтүүр эсвэл огноогоо өөрчлөөд дахин харна уу'}
          </span>
        }
      />
    }
  />
);
