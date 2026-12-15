import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  type Icon,
  IconBuilding,
  IconBuildingStore,
  IconCalendar,
  IconCircleDot,
  IconHash,
  IconPlus,
  IconReceipt2,
  IconTruckDelivery,
  IconUser,
  IconUserCircle,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  CompaniesInline,
  CustomersInline,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  type TListFilterField,
  useOpenRecord,
  useUnits,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { CursorTable } from '~/components/CursorTable.tsx';
import {
  AnchorCell,
  BranchCell,
  DateCell,
  head,
  MinorMoneyCell,
  sticky,
} from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import { OrderStatusCell, PAYMENT_INFO, PAYMENTS, STATUS_INFO } from './status.tsx';
import { TakenBy } from './TakenBy.tsx';
import {
  ORDER_STATUSES,
  ORDER_TYPE,
  type OrderKind,
  type OrderRow,
  useOrders,
} from './useOrders.ts';
import { CURRENCY } from '~/components/currency.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const columnsOf = (t: Translate, open: (id: string) => void): RecordTableColumnDef<OrderRow>[] => [
  {
    id: 'number',
    header: head(IconHash, t('number', 'Number')),
    size: 160,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original.id)}>{row.original.number}</AnchorCell>
    ),
  },
  {
    id: 'createdAt',
    header: head(IconCalendar, t('taken', 'Taken')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.createdAt} />,
  },
  {
    id: 'status',
    header: head(IconCircleDot, t('status', 'Status')),
    size: 120,
    cell: ({ row }) => <OrderStatusCell order={row.original} />,
  },
  {
    id: 'deliveryDate',
    header: head(IconTruckDelivery, t('delivery-date', 'Delivery day')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.deliveryDate} />,
  },
  {
    id: 'branch',
    header: head(IconBuildingStore, t('branch', 'Branch')),
    size: 180,
    cell: ({ row }) => <BranchCell id={row.original.branchId} />,
  },
  {
    id: 'customer',
    header: head(IconUserCircle, t('customer', 'Customer')),
    size: 180,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        {row.original.customerId && (
          <CustomersInline
            customerIds={[row.original.customerId]}
            contacts={contactSearchQueries}
          />
        )}
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'company',
    header: head(IconBuilding, t('company', 'Company')),
    size: 180,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        {row.original.companyId && (
          <CompaniesInline companyIds={[row.original.companyId]} contacts={contactSearchQueries} />
        )}
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'seller',
    header: head(IconUser, t('sold-by', 'Sold by')),
    size: 180,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <TakenBy id={row.original.createdBy} />
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'total',
    header: head(IconReceipt2, t('total', 'Total')),
    size: 140,
    cell: ({ row }) => (
      <MinorMoneyCell value={row.original.total} currency={row.original.currency} />
    ),
  },
];

const useFields = (): TListFilterField[] => {
  const { t } = useTranslation('retail');
  const branches = useUnits(unitQueries, 'branch');

  return [
    {
      path: 'subject.status',
      label: t('status', 'Status'),
      type: 'select',
      options: ORDER_STATUSES.map((status) => ({
        value: status,
        label: t(STATUS_INFO[status].key, STATUS_INFO[status].label),
      })),
    },
    {
      path: 'subject.branchId',
      label: t('branch', 'Branch'),
      type: 'select',
      options: branches.units.map((unit) => ({ value: unit.id, label: unit.name })),
    },
    { path: 'subject.customerId', label: t('customer', 'Customer'), type: 'customer' },
    { path: 'subject.companyId', label: t('company', 'Company'), type: 'company' },
    { path: 'subject.createdBy', label: t('sold-by', 'Sold by'), type: 'member' },
    {
      path: 'subject.payment',
      label: t('payment', 'Payment'),
      type: 'select',
      options: PAYMENTS.map((payment) => ({
        value: payment,
        label: t(PAYMENT_INFO[payment].key, PAYMENT_INFO[payment].label),
      })),
    },
    { path: 'subject.total', label: t('total', 'Total'), type: 'number', currency: CURRENCY },
    { path: 'subject.deliveryDate', label: t('delivery-date', 'Delivery day'), type: 'date' },
    { path: 'subject.createdAt', label: t('taken', 'Taken'), type: 'date' },
    { path: 'subject.shippedAt', label: t('shipped-at', 'Shipped'), type: 'date' },
    { path: 'subject.deliveredAt', label: t('delivered-at', 'Delivered'), type: 'date' },
  ];
};

export const OrdersList = ({
  kind,
  title,
  icon,
  empty,
}: {
  kind: OrderKind;
  title: string;
  icon: Icon;
  empty: { title: string; hint: string };
}) => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const can = useCan();

  // A shop places its own orders in the portal; members add every other kind here.
  const canAdd =
    kind !== 'portal' && can(kind === 'transfer' ? PERMISSIONS.stockManage : PERMISSIONS.orderSell);

  const { data, isPending, error, hasNextPage, fetchNextPage } = useOrders(kind);
  const rows = data?.pages.flatMap((page) => page.items) ?? [];

  const addButton = canAdd && (
    <Button onClick={() => openNew(ORDER_TYPE, { kind })}>
      <IconPlus />
      {t('add-order', 'New order')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: title, icon }]} />
        </PageHeader.Start>
        <PageHeader.End>{addButton}</PageHeader.End>
      </PageHeader>
      <ViewBar allLabel={t('all-orders', 'All orders')}>
        <ListFilter
          id={`retail-${kind}-orders`}
          fields={useFields()}
          members={memberQueries}
          contacts={contactSearchQueries}
          totalCount={isPending ? undefined : rows.length}
        />
      </ViewBar>
      <CursorTable
        tableId={`retail_${kind}_orders`}
        columns={columnsOf(t, (id) => open({ contentType: ORDER_TYPE, contentId: id }))}
        stickyColumns={sticky('number')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{empty.title}</Empty.Title>
              <Empty.Description>{empty.hint}</Empty.Description>
            </Empty.Header>
            {addButton}
          </Empty>
        }
      />
    </PageContainer>
  );
};
