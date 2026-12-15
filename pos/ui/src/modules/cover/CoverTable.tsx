import {
  IconCalendarClock,
  IconCalendarPlus,
  IconCalendarStats,
  IconCircleDot,
  IconCloud,
  IconClockCheck,
  IconUser,
  IconUserEdit,
} from '@tabler/icons-react';
import { type RecordTableColumnDef, RecordTableInlineCell } from 'erxes-ui';
import { formatDate } from '@/lib/dates';
import type { Cover } from '@/lib/types';
import {
  column,
  ListEmpty,
  moreColumn,
  NameCell,
  PagedTable,
  type Paging,
  RelativeDateCell,
  UserCell,
} from '@/modules/records/PagedTable';
import { CoverItemAction } from './CoverItemAction';
import { CoverStatusBadge, CoverSyncState } from './CoverStatus';

const columnsOf = (
  onOpen: (id: string) => void,
  onPrint: (id: string) => void,
): RecordTableColumnDef<Cover>[] => [
  moreColumn((cover) => <CoverItemAction cover={cover} onOpen={onOpen} onPrint={onPrint} />),
  column('period', 'Хугацаа', IconCalendarStats, 280, (cover) => (
    <NameCell onOpen={() => onOpen(cover.id)}>
      {formatDate(cover.beginAt)} → {formatDate(cover.endAt)}
    </NameCell>
  )),
  column('status', 'Төлөв', IconCircleDot, 190, (cover) => (
    <RecordTableInlineCell>
      <CoverStatusBadge status={cover.status} />
    </RecordTableInlineCell>
  )),
  column('sync', 'erxes', IconCloud, 170, (cover) => (
    <RecordTableInlineCell>
      <CoverSyncState cover={cover} />
    </RecordTableInlineCell>
  )),
  column('createdUser', 'Үүсгэсэн', IconUser, 230, (cover) => <UserCell userId={cover.userId} />),
  column('createdAt', 'Үүсгэсэн огноо', IconCalendarPlus, 160, (cover) => (
    <RelativeDateCell value={cover.createdAt} />
  )),
  column('updatedBy', 'Өөрчилсөн', IconUserEdit, 230, (cover) => (
    <UserCell userId={cover.updatedBy} />
  )),
  column('updatedAt', 'Өөрчилсөн огноо', IconCalendarClock, 160, (cover) => (
    <RelativeDateCell value={cover.updatedAt} />
  )),
];

export const CoverTable = ({
  covers,
  paging,
  onOpen,
  onPrint,
}: {
  covers: Cover[];
  paging: Paging;
  onOpen: (id: string) => void;
  onPrint: (id: string) => void;
}) => (
  <PagedTable
    tableId="pos_covers"
    columns={columnsOf(onOpen, onPrint)}
    rows={covers}
    paging={paging}
    stickyColumns={['more', 'period']}
    empty={
      <ListEmpty
        icon={IconClockCheck}
        title="Хаалт олдсонгүй"
        description="Шүүлтүүрээ өөрчлөх эсвэл шинэ хаалт нэмнэ үү"
      />
    }
  />
);
