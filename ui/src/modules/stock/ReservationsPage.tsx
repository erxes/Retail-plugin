import { unitQueries } from '@erxes/core-contract/client';
import { productSearchQueries } from '@/products/productQueries.ts';
import { ORDER_TYPE } from '@/selling/useOrders.ts';
import {
  IconBox,
  IconBuildingStore,
  IconCalendar,
  IconFileText,
  IconLock,
} from '@tabler/icons-react';
import type { InferClientOutputs } from '@orpc/client';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { Client } from '@retail/api';
import {
  AppBreadcrumb,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  type TListFilterField,
  useListFilterParams,
  useOpenRecord,
  useUnits,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import {
  AnchorCell,
  BranchCell,
  DateCell,
  head,
  productMoreColumn,
  NumberCell,
  ProductCell,
  sticky,
  TextCell,
} from '~/components/columns.tsx';
import { CursorTable } from '~/components/CursorTable.tsx';
import { orpc } from '~/orpc.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Reservation = InferClientOutputs<Client>['stock']['reservations']['items'][number];

const useReservations = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.stock.reservations.infiniteOptions({
      input: (cursor: number | undefined) => ({ cursor, search, filter }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
};

const OrderCell = ({ reservation }: { reservation: Reservation }) => {
  const { open } = useOpenRecord();

  return reservation.referenceType.startsWith('retail.') ? (
    <AnchorCell
      onOpen={() => open({ contentType: ORDER_TYPE, contentId: reservation.referenceId })}
    >
      {reservation.note}
    </AnchorCell>
  ) : (
    <TextCell>{reservation.note}</TextCell>
  );
};

const columnsOf = (t: Translate): RecordTableColumnDef<Reservation>[] => [
  productMoreColumn<Reservation>(),
  {
    id: 'product',
    header: head(IconBox, t('product', 'Product')),
    size: 280,
    cell: ({ row }) => <ProductCell id={row.original.productId} />,
  },
  {
    id: 'branch',
    header: head(IconBuildingStore, t('branch', 'Branch')),
    size: 200,
    cell: ({ row }) => <BranchCell id={row.original.branchId} />,
  },
  {
    id: 'quantity',
    header: head(IconLock, t('held', 'Held by orders')),
    size: 140,
    cell: ({ row }) => <NumberCell value={row.original.quantity} />,
  },
  {
    id: 'order',
    header: head(IconFileText, t('order', 'Order')),
    size: 220,
    cell: ({ row }) => <OrderCell reservation={row.original} />,
  },
  {
    id: 'createdAt',
    header: head(IconCalendar, t('since', 'Since')),
    size: 160,
    cell: ({ row }) => <DateCell value={row.original.createdAt} />,
  },
];

const TABLE_ID = 'retail_stock_reservations';

export const ReservationsPage = () => {
  const { t } = useTranslation('retail');
  const branches = useUnits(unitQueries, 'branch');
  const { data, isPending, error, hasNextPage, fetchNextPage } = useReservations();
  const list = data?.pages.flatMap((page) => page.items) ?? [];

  const fields: TListFilterField[] = [
    { path: 'subject.productId', label: t('product', 'Product'), type: 'product' },
    {
      path: 'subject.branchId',
      label: t('branch', 'Branch'),
      type: 'select',
      options: branches.units.map((unit) => ({ value: unit.id, label: unit.name })),
    },
    { path: 'subject.createdAt', label: t('since', 'Since'), type: 'date' },
  ];

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('reservations', 'Reservations'), icon: IconLock }]} />
        </PageHeader.Start>
      </PageHeader>
      <ViewBar allLabel={t('all-reservations', 'All reservations')}>
        <ListFilter
          id="retail-stock-reservations"
          fields={fields}
          products={productSearchQueries}
          loading={branches.loading}
          totalCount={isPending ? undefined : list.length}
          totalCapped={hasNextPage}
        />
      </ViewBar>
      <CursorTable
        tableId={TABLE_ID}
        columns={columnsOf(t)}
        stickyColumns={sticky('product')}
        rows={list}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('reservations-empty', 'Nothing is held')}</Empty.Title>
              <Empty.Description>
                {t(
                  'reservations-empty-hint',
                  'A draft order holds its products here until it is confirmed, paid or cancelled.',
                )}
              </Empty.Description>
            </Empty.Header>
          </Empty>
        }
      />
    </PageContainer>
  );
};
