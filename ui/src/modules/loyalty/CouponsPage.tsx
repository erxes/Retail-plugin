import {
  IconCalendarOff,
  IconCalendarPlus,
  IconCircleDot,
  IconDiscount,
  IconHash,
  IconLabel,
  IconPlus,
  IconRepeat,
  IconTicket,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  type TListFilterField,
  useMoney,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { rowsOf } from '~/components/coreCursor.ts';
import { CursorTable } from '~/components/CursorTable.tsx';
import { AnchorCell, DateCell, head, StateCell, sticky, TextCell } from '~/components/columns.tsx';
import { dayBefore } from '~/components/days.ts';
import { useCan } from '~/components/useCan.ts';
import { COUPON_TYPE, type Coupon, useCoupons } from './useLoyalty.ts';
import { CURRENCY } from '~/components/currency.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const DiscountCell = ({ coupon }: { coupon: Coupon }) => {
  const money = useMoney();

  return (
    <TextCell>
      {coupon.kind === 'percent' ? `${coupon.value}%` : money(coupon.value, CURRENCY)}
    </TextCell>
  );
};

const columnsOf = (t: Translate, open: (id: string) => void): RecordTableColumnDef<Coupon>[] => [
  {
    id: 'code',
    header: head(IconHash, t('code', 'Code')),
    size: 180,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original.id)}>{row.original.code}</AnchorCell>
    ),
  },
  {
    id: 'name',
    header: head(IconLabel, t('name', 'Name')),
    size: 220,
    cell: ({ row }) => <TextCell muted>{row.original.name}</TextCell>,
  },
  {
    id: 'discount',
    header: head(IconDiscount, t('discount', 'Discount')),
    size: 140,
    cell: ({ row }) => <DiscountCell coupon={row.original} />,
  },
  {
    id: 'uses',
    header: head(IconRepeat, t('uses', 'Uses')),
    size: 110,
    cell: ({ row }) => (
      <TextCell>
        {row.original.usageLimit === null
          ? row.original.used
          : `${row.original.used} / ${row.original.usageLimit}`}
      </TextCell>
    ),
  },
  {
    id: 'status',
    header: head(IconCircleDot, t('status', 'Status')),
    size: 120,
    cell: ({ row }) => <StateCell value={row.original.status} />,
  },
  {
    id: 'endsAt',
    header: head(IconCalendarOff, t('ends', 'Ends')),
    size: 130,
    cell: ({ row }) => <DateCell value={dayBefore(row.original.endsAt)} />,
  },
  {
    id: 'createdAt',
    header: head(IconCalendarPlus, t('created-at', 'Created')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.createdAt} />,
  },
];

const fieldsOf = (t: Translate): TListFilterField[] => [
  {
    path: 'subject.kind',
    label: t('discount', 'Discount'),
    type: 'select',
    options: [
      { value: 'percent', label: t('percent-off', 'Percent off') },
      { value: 'amount', label: t('amount-off', 'Amount off') },
    ],
  },
  {
    path: 'subject.status',
    label: t('status', 'Status'),
    type: 'select',
    options: [
      { value: 'active', label: t('active', 'Active') },
      { value: 'archived', label: t('archived', 'Archived') },
    ],
  },
  { path: 'subject.endsAt', label: t('ends', 'Ends'), type: 'date' },
  { path: 'subject.createdAt', label: t('created-at', 'Created'), type: 'date' },
];

export const CouponsPage = () => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const canManage = useCan()(PERMISSIONS.loyaltyManage);
  const { data, isPending, error, hasNextPage, fetchNextPage } = useCoupons();
  const { rows, totalCount } = rowsOf(data);

  const addButton = canManage && (
    <Button onClick={() => openNew(COUPON_TYPE)}>
      <IconPlus />
      {t('add-coupon', 'Add coupon')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('coupons', 'Coupons'), icon: IconTicket }]} />
        </PageHeader.Start>
        <PageHeader.End>{addButton}</PageHeader.End>
      </PageHeader>
      <ViewBar allLabel={t('all-coupons', 'All coupons')}>
        <ListFilter
          id="retail-coupons"
          fields={fieldsOf(t)}
          totalCount={isPending ? undefined : totalCount}
          totalCapped={false}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_coupons"
        columns={columnsOf(t, (id) => open({ contentType: COUPON_TYPE, contentId: id }))}
        stickyColumns={sticky('code')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('coupons-empty', 'No coupons yet')}</Empty.Title>
              <Empty.Description>
                {t('coupons-empty-hint', 'Codes that take a percent or an amount off an order.')}
              </Empty.Description>
            </Empty.Header>
            {addButton}
          </Empty>
        }
      />
    </PageContainer>
  );
};
