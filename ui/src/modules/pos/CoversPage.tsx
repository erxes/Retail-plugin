import { memberQueries } from '@erxes/core-contract/client';
import {
  IconArrowBackUp,
  IconCalendar,
  IconCash,
  IconCashRegister,
  IconCircleCheck,
  IconUser,
} from '@tabler/icons-react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Badge,
  Empty,
  MemberInline,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  toast,
  useFormat,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { CURRENCY } from '~/components/currency.ts';
import {
  head,
  MinorMoneyCell,
  moreColumn,
  RowMenu,
  sticky,
  TextCell,
} from '~/components/columns.tsx';
import { CursorTable } from '~/components/CursorTable.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { type Cover, usePosList } from './usePos.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const sumOf = (cover: Cover, part: 'expected' | 'counted') =>
  cover.details.reduce((sum, detail) => sum + detail[part], 0);

const CoverMenu = ({ row }: { row: Cover }) => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const manages = useCan()(PERMISSIONS.settingsManage);

  const sendBack = useMutation(
    orpc.posCovers.sendBack.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: orpc.posCovers.key() }),
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  return (
    <RowMenu
      actions={[
        manages &&
          row.status === 'confirm' &&
          !row.sentBackAt && {
            value: 'send-back',
            icon: IconArrowBackUp,
            label: t('send-cover-back', 'Send back to count again'),
            onSelect: () => sendBack.mutate({ id: row.id }),
          },
      ]}
    />
  );
};

const StatusCell = ({ cover }: { cover: Cover }) => {
  const { t } = useTranslation('retail');

  const [variant, label] = cover.sentBackAt
    ? (['warning', t('cover-sent-back', 'Sent back')] as const)
    : cover.status === 'confirm'
      ? (['success', t('cover-confirmed', 'Confirmed')] as const)
      : (['muted', t('cover-recounting', 'Counted again')] as const);

  return (
    <RecordTableInlineCell>
      <Badge variant={variant}>{label}</Badge>
    </RecordTableInlineCell>
  );
};

const PeriodCell = ({ cover }: { cover: Cover }) => {
  const { dateTime, time } = useFormat();

  return (
    <TextCell>
      {cover.beginAt ? dateTime(cover.beginAt) : '—'} – {cover.endAt ? time(cover.endAt) : '—'}
    </TextCell>
  );
};

/** The POS and which of its tills: a place's cashiers each count at their own. */
const TillCell = ({ cover, posName }: { cover: Cover; posName: string }) => {
  const { t } = useTranslation('retail');

  return (
    <TextCell>
      {[
        posName,
        cover.deviceNumber && t('till-number', 'Till {{number}}', { number: cover.deviceNumber }),
      ]
        .filter(Boolean)
        .join(' · ')}
    </TextCell>
  );
};

const columnsOf = (
  t: Translate,
  posName: (id: string) => string,
): RecordTableColumnDef<Cover>[] => [
  moreColumn<Cover>(CoverMenu),
  {
    id: 'pos',
    header: head(IconCashRegister, t('pos', 'POS')),
    size: 220,
    cell: ({ row }) => <TillCell cover={row.original} posName={posName(row.original.posId)} />,
  },
  {
    id: 'cashier',
    header: head(IconUser, t('cashier', 'Cashier')),
    size: 180,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        {row.original.userId && (
          <MemberInline memberId={row.original.userId} members={memberQueries} />
        )}
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'period',
    header: head(IconCalendar, t('cover-period', 'Shift')),
    size: 220,
    cell: ({ row }) => <PeriodCell cover={row.original} />,
  },
  {
    id: 'expected',
    header: head(IconCash, t('cover-expected', 'Taken')),
    size: 140,
    cell: ({ row }) => (
      <MinorMoneyCell value={sumOf(row.original, 'expected')} currency={CURRENCY} />
    ),
  },
  {
    id: 'counted',
    header: head(IconCash, t('cover-counted', 'Counted')),
    size: 140,
    cell: ({ row }) => (
      <MinorMoneyCell value={sumOf(row.original, 'counted')} currency={CURRENCY} />
    ),
  },
  {
    id: 'difference',
    header: head(IconCash, t('cover-difference', 'Difference')),
    size: 140,
    cell: ({ row }) => (
      <MinorMoneyCell
        value={sumOf(row.original, 'counted') - sumOf(row.original, 'expected')}
        currency={CURRENCY}
      />
    ),
  },
  {
    id: 'status',
    header: head(IconCircleCheck, t('status', 'Status')),
    size: 150,
    cell: ({ row }) => <StatusCell cover={row.original} />,
  },
];

/** The cash-ups cashiers confirmed at the stores' tills, the latest first. */
export const CoversPage = () => {
  const { t } = useTranslation('retail');
  const poses = usePosList();
  const nameOf = new Map(poses.data?.items.map((pos) => [pos.id, pos.name]));

  const covers = useInfiniteQuery(
    orpc.posCovers.list.infiniteOptions({
      input: (cursor: number | undefined) => ({ cursor }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('covers', 'Cash-ups'), icon: IconCash }]} />
        </PageHeader.Start>
      </PageHeader>
      <CursorTable
        tableId="retail_pos_covers"
        columns={columnsOf(t, (id) => nameOf.get(id) ?? '')}
        stickyColumns={sticky('pos')}
        rows={covers.data?.pages.flatMap((page) => page.items) ?? []}
        loading={covers.isPending}
        error={covers.error}
        hasNextPage={covers.hasNextPage}
        fetchNextPage={() => void covers.fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('covers-empty', 'No cash-ups yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'covers-empty-hint',
                  'A cashier closes their shift at the till: what they counted of each payment type comes here.',
                )}
              </Empty.Description>
            </Empty.Header>
          </Empty>
        }
      />
    </PageContainer>
  );
};
