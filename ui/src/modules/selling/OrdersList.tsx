import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconBuildingStore,
  IconCalendar,
  IconCircleDot,
  IconHash,
  IconInbox,
  IconPlus,
  IconReceipt2,
  IconShoppingCart,
  IconTruckDelivery,
  IconUser,
  IconUserCircle,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  CompaniesInline,
  CustomersInline,
  DropdownMenu,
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
  TextCell,
} from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import {
  KIND_INFO,
  ORDER_KINDS,
  OrderStatusCell,
  PAYMENT_INFO,
  PAYMENTS,
  STEP_INFO,
  STEPS,
} from './status.tsx';
import { TakenBy } from './TakenBy.tsx';
import { ORDER_TYPE, type OrderKind, type OrderRow, useOrders } from './useOrders.ts';
import { CURRENCY } from '~/components/currency.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

/** Who an order is for: the shop, the customer, or the place a transfer goes to. */
const BuyerCell = ({ order }: { order: OrderRow }) => {
  if (order.kind === 'transfer') return <BranchCell id={order.toBranchId} />;

  return (
    <RecordTableInlineCell>
      {order.companyId ? (
        <CompaniesInline companyIds={[order.companyId]} contacts={contactSearchQueries} />
      ) : (
        order.customerId && (
          <CustomersInline customerIds={[order.customerId]} contacts={contactSearchQueries} />
        )
      )}
    </RecordTableInlineCell>
  );
};

/** What is read first: which order, whose, how far it is and what it comes to. */
const mainColumns = (
  t: Translate,
  open: (id: string) => void,
): RecordTableColumnDef<OrderRow>[] => [
  {
    id: 'number',
    header: head(IconHash, t('number', 'Number')),
    size: 130,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original.id)}>{row.original.number}</AnchorCell>
    ),
  },
  {
    id: 'buyer',
    header: head(IconUserCircle, t('buyer', 'Buyer')),
    size: 220,
    cell: ({ row }) => <BuyerCell order={row.original} />,
  },
  {
    id: 'status',
    header: head(IconCircleDot, t('status', 'Status')),
    size: 110,
    cell: ({ row }) => <OrderStatusCell order={row.original} />,
  },
  {
    id: 'total',
    header: head(IconReceipt2, t('total', 'Total')),
    size: 130,
    cell: ({ row }) => (
      <MinorMoneyCell value={row.original.total} currency={row.original.currency} />
    ),
  },
  {
    id: 'deliveryDate',
    header: head(IconTruckDelivery, t('delivery-date', 'Delivery day')),
    size: 120,
    cell: ({ row }) => <DateCell value={row.original.deliveryDate} />,
  },
];

const columnsOf = (t: Translate, open: (id: string) => void): RecordTableColumnDef<OrderRow>[] => [
  ...mainColumns(t, open),
  {
    id: 'createdAt',
    header: head(IconCalendar, t('taken', 'Taken')),
    size: 120,
    cell: ({ row }) => <DateCell value={row.original.createdAt} />,
  },
  {
    id: 'kind',
    header: head(IconInbox, t('order-from', 'From')),
    size: 150,
    cell: ({ row }) => (
      <TextCell>{t(KIND_INFO[row.original.kind].key, KIND_INFO[row.original.kind].label)}</TextCell>
    ),
  },
  {
    id: 'branch',
    header: head(IconBuildingStore, t('branch', 'Branch')),
    size: 180,
    cell: ({ row }) => <BranchCell id={row.original.branchId} />,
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
];

const useFields = (): TListFilterField[] => {
  const { t } = useTranslation('retail');
  const branches = useUnits(unitQueries, 'branch');

  return [
    {
      path: 'subject.kind',
      label: t('order-from', 'From'),
      type: 'select',
      options: ORDER_KINDS.map((kind) => ({
        value: kind,
        label: t(KIND_INFO[kind].key, KIND_INFO[kind].label),
      })),
    },
    {
      path: 'subject.step',
      label: t('order-step', 'Step'),
      type: 'select',
      options: STEPS.map((step) => ({
        value: step,
        label: t(STEP_INFO[step].key, STEP_INFO[step].label),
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

/** The kinds a member starts here, and what lets them: a shop places its own in the portal. */
const NEW_KINDS: { kind: Exclude<OrderKind, 'portal'>; key: string; label: string }[] = [
  { kind: 'rep', key: 'new-shop-order', label: 'A shop’s order, by phone or in the office' },
  { kind: 'pos', key: 'new-pos-order', label: 'Till sale' },
  { kind: 'transfer', key: 'new-transfer', label: 'Ask a warehouse for goods' },
];

const NewOrder = () => {
  const { t } = useTranslation('retail');
  const { openNew } = useOpenRecord();
  const can = useCan();

  const kinds = NEW_KINDS.filter(({ kind }) =>
    can(kind === 'transfer' ? PERMISSIONS.stockManage : PERMISSIONS.orderSell),
  );

  if (!kinds.length) return null;

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger render={<Button />}>
        <IconPlus />
        {t('add-order', 'New order')}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" className="min-w-56">
        {kinds.map(({ kind, key, label }) => (
          <DropdownMenu.Item key={kind} onClick={() => openNew(ORDER_TYPE, { kind })}>
            {t(key, label)}
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/**
 * Every order in one list, whoever took it: a till's, a rep's, a shop's own and transfers, each
 * filtered by where it came from and its step, the steps Today counts.
 */
export const OrdersPage = () => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const { data, isPending, error, hasNextPage, fetchNextPage } = useOrders();
  const rows = data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('orders', 'Orders'), icon: IconShoppingCart }]} />
        </PageHeader.Start>
        <PageHeader.End>
          <NewOrder />
        </PageHeader.End>
      </PageHeader>
      <ViewBar recordType={ORDER_TYPE} allLabel={t('all-orders', 'All orders')}>
        <ListFilter
          id="retail-orders"
          recordType={ORDER_TYPE}
          fields={useFields()}
          members={memberQueries}
          contacts={contactSearchQueries}
          totalCount={isPending ? undefined : rows.length}
          totalCapped={hasNextPage}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_orders"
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
              <Empty.Title>{t('orders-empty', 'No orders yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'orders-empty-hint',
                  'A till’s sales, reps’ orders, shops’ own orders and transfers all show here: filter them by where they came from and their step.',
                )}
              </Empty.Description>
            </Empty.Header>
            <NewOrder />
          </Empty>
        }
      />
    </PageContainer>
  );
};
