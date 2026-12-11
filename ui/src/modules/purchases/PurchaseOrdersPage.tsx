import { memberQueries } from '@erxes/core-contract/client';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import {
  IconBuilding,
  IconBuildingStore,
  IconCalendar,
  IconCircleDot,
  IconCoins,
  IconHash,
  IconPlus,
  IconSend,
  IconTrash,
  IconTruck,
  IconTruckDelivery,
  IconUser,
  IconX,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  CompaniesInline,
  Empty,
  DisplayMenu,
  ListFilter,
  MemberInline,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  type TListFilterField,
  useFormat,
  useListDisplay,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import {
  AnchorCell,
  BranchCell,
  DateCell,
  head,
  MoneyCell,
  moreColumn,
  RowMenu,
  sticky,
  useEditAction,
} from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import { CursorTable } from '~/components/CursorTable.tsx';
import { PURCHASE_STATUSES, PurchaseStatusBadge, STATUS_INFO } from './status.tsx';
import {
  CURRENCY,
  PURCHASE_ORDER_TYPE,
  type PurchaseOrderRow,
  usePurchaseOrders,
} from './usePurchaseOrders.ts';
import { useOrderSteps } from './useOrderSteps.ts';
import { PurchaseOrdersBoard, PURCHASE_ORDERS_DISPLAY } from './PurchaseOrdersBoard.tsx';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Row = PurchaseOrderRow;

const ArrivedCell = ({ order }: { order: Row }) => {
  const { number } = useFormat();

  return (
    <RecordTableInlineCell className="justify-end">
      <span className="tabular-nums">
        {number(order.receivedQuantity)} / {number(order.quantity)}
      </span>
    </RecordTableInlineCell>
  );
};

type Open = (order: Row) => void;

const OrderMenu = ({ row }: { row: Row }) => {
  const { t } = useTranslation('retail');
  const can = useCan();
  const { open } = useOpenRecord();
  const steps = useOrderSteps();
  const manage = can(PERMISSIONS.purchaseManage);
  const draft = row.status === 'draft';

  const edit = useEditAction(draft && manage, () =>
    open({ contentType: PURCHASE_ORDER_TYPE, contentId: row.id }),
  );

  return (
    <RowMenu
      actions={[
        edit,
        draft &&
          manage && {
            value: 'send',
            icon: IconSend,
            label: t('send', 'Send'),
            onSelect: () => steps.send(row.id),
          },
        row.status === 'ordered' &&
          row.receivedQuantity === 0 &&
          manage && {
            value: 'cancel',
            icon: IconX,
            label: t('cancel-order', 'Cancel order'),
            onSelect: () => steps.cancel(row.id),
          },
        draft &&
          manage && {
            value: 'delete',
            icon: IconTrash,
            label: t('delete', 'Delete'),
            onSelect: () => steps.remove(row.id),
            destructive: true,
          },
      ]}
    />
  );
};

const columnsOf = (t: Translate, open: Open): RecordTableColumnDef<Row>[] => [
  moreColumn<Row>(OrderMenu),
  {
    id: 'number',
    header: head(IconHash, t('number', 'Number')),
    size: 140,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original)}>{row.original.number}</AnchorCell>
    ),
  },
  {
    id: 'status',
    header: head(IconCircleDot, t('status', 'Status')),
    size: 120,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <PurchaseStatusBadge status={row.original.status} />
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'supplier',
    header: head(IconBuilding, t('supplier', 'Supplier')),
    size: 220,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <CompaniesInline contacts={contactSearchQueries} companyIds={[row.original.supplierId]} />
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'branch',
    header: head(IconBuildingStore, t('arrives-at', 'Arrives at')),
    size: 180,
    cell: ({ row }) => <BranchCell id={row.original.branchId} />,
  },
  {
    id: 'expectedAt',
    header: head(IconCalendar, t('expected', 'Expected')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.expectedAt} />,
  },
  {
    id: 'arrived',
    header: head(IconTruckDelivery, t('arrived', 'Arrived')),
    size: 120,
    cell: ({ row }) => <ArrivedCell order={row.original} />,
  },
  {
    id: 'total',
    header: head(IconCoins, t('total', 'Total')),
    size: 150,
    cell: ({ row }) => <MoneyCell value={row.original.total} currency={CURRENCY} />,
  },
  {
    id: 'createdBy',
    header: head(IconUser, t('created-by', 'Created by')),
    size: 200,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <MemberInline memberId={row.original.createdBy} members={memberQueries} />
      </RecordTableInlineCell>
    ),
  },
];

const fieldsOf = (t: Translate): TListFilterField[] => [
  {
    path: 'subject.status',
    label: t('status', 'Status'),
    type: 'select',
    options: PURCHASE_STATUSES.map((status) => ({
      value: status,
      label: t(STATUS_INFO[status].key, STATUS_INFO[status].label),
    })),
  },
  { path: 'subject.supplierId', label: t('supplier', 'Supplier'), type: 'company' },
  { path: 'subject.expectedAt', label: t('expected', 'Expected'), type: 'date' },
  { path: 'subject.orderedAt', label: t('ordered-on', 'Ordered on'), type: 'date' },
  { path: 'subject.createdBy', label: t('created-by', 'Created by'), type: 'member' },
];

const TABLE_ID = 'retail_purchase_orders';

export const PurchaseOrdersPage = () => {
  const { t } = useTranslation('retail');
  const [display] = useListDisplay(PURCHASE_ORDERS_DISPLAY);
  const { open, openNew } = useOpenRecord();
  const { data, isPending, error, hasNextPage, fetchNextPage } = usePurchaseOrders();
  const list = data?.pages.flatMap((page) => page.items) ?? [];

  const add = useCan()(PERMISSIONS.purchaseManage) && (
    <Button onClick={() => openNew(PURCHASE_ORDER_TYPE)}>
      <IconPlus />
      {t('add-purchase-order', 'New purchase order')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('purchase-orders', 'Purchase orders'), icon: IconTruck }]}
          />
        </PageHeader.Start>
        <PageHeader.End>{add}</PageHeader.End>
      </PageHeader>
      <ViewBar recordType={PURCHASE_ORDER_TYPE} allLabel={t('all-orders', 'All orders')}>
        <ListFilter
          id="retail-purchase-orders"
          recordType={PURCHASE_ORDER_TYPE}
          fields={fieldsOf(t)}
          members={memberQueries}
          contacts={contactSearchQueries}
          totalCount={isPending ? undefined : list.length}
          totalCapped={hasNextPage}
        >
          <DisplayMenu list={PURCHASE_ORDERS_DISPLAY} />
        </ListFilter>
      </ViewBar>
      {display === 'board' ? (
        <PurchaseOrdersBoard />
      ) : (
        <CursorTable
          tableId={TABLE_ID}
          columns={columnsOf(t, (order) =>
            open({ contentType: PURCHASE_ORDER_TYPE, contentId: order.id }),
          )}
          stickyColumns={sticky('number')}
          rows={list}
          loading={isPending}
          error={error}
          hasNextPage={hasNextPage}
          fetchNextPage={() => void fetchNextPage()}
          empty={
            <Empty>
              <Empty.Header>
                <Empty.Title>{t('orders-empty', 'No purchase orders yet')}</Empty.Title>
                <Empty.Description>
                  {t(
                    'orders-empty-hint',
                    'Order goods from suppliers; what arrives goes into stock at its landed cost.',
                  )}
                </Empty.Description>
              </Empty.Header>
              {add}
            </Empty>
          }
        />
      )}
    </PageContainer>
  );
};
