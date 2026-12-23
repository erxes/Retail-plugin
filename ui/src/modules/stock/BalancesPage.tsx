import { unitQueries } from '@erxes/core-contract/client';
import { productSearchQueries } from '@/products/productQueries.ts';
import {
  IconBox,
  IconBuildingStore,
  IconBuildingWarehouse,
  IconCircleCheck,
  IconLock,
  IconStack2,
  IconTruckDelivery,
} from '@tabler/icons-react';
import type { InferClientOutputs } from '@orpc/client';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { Client } from '@retail/api';
import {
  AppBreadcrumb,
  Empty,
  Import,
  ListFilter,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  type TListFilterField,
  useListFilterParams,
  useUnits,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import {
  BranchCell,
  head,
  productMoreColumn,
  NamedProductCell,
  QuantityCell,
  sticky,
} from '~/components/columns.tsx';
import { CursorTable } from '~/components/CursorTable.tsx';
import { orpc, PLUGIN } from '~/orpc.ts';
import { useWorkingPlace } from '~/components/places.tsx';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Balance = InferClientOutputs<Client>['stock']['balances']['items'][number] & { id: string };

const useBalances = () => {
  const { filter, search } = useListFilterParams();
  const branchId = useWorkingPlace();

  return useInfiniteQuery(
    orpc.stock.balances.infiniteOptions({
      input: (cursor: number | undefined) => ({ cursor, search, filter, branchId }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
};

const columnsOf = (t: Translate): RecordTableColumnDef<Balance>[] => [
  productMoreColumn<Balance>(),
  {
    id: 'product',
    header: head(IconBox, t('product', 'Product')),
    size: 300,
    cell: ({ row }) => <NamedProductCell {...row.original} />,
  },
  {
    id: 'branch',
    header: head(IconBuildingStore, t('branch', 'Branch')),
    size: 220,
    cell: ({ row }) => <BranchCell id={row.original.branchId} />,
  },
  {
    id: 'quantity',
    header: head(IconStack2, t('in-stock', 'In stock')),
    size: 130,
    cell: ({ row }) => <QuantityCell value={row.original.quantity} counted={row.original} />,
  },
  {
    id: 'reserved',
    header: head(IconLock, t('held', 'Held by orders')),
    size: 130,
    cell: ({ row }) => <QuantityCell value={row.original.reserved} counted={row.original} />,
  },
  {
    id: 'free',
    header: head(IconCircleCheck, t('free', 'Free')),
    size: 130,
    cell: ({ row }) => <QuantityCell value={row.original.free} counted={row.original} />,
  },
  {
    id: 'coming',
    header: head(IconTruckDelivery, t('coming', 'Coming')),
    size: 130,
    cell: ({ row }) => <QuantityCell value={row.original.coming} counted={row.original} />,
  },
];

const TABLE_ID = 'retail_stock_balances';

/** Opening stock from a file, through core's import: the way a place starts with what it holds. */
const OpeningImport = () => {
  const { t } = useTranslation('retail');

  return (
    <Import
      recordType={`${PLUGIN}:opening_stock`}
      title={t('opening-stock-import', 'Import opening stock')}
    >
      <p className="text-xs text-muted-foreground">
        {t(
          'opening-stock-guide',
          'A row per product and place: the place’s name or code, the product code, unit and quantity, and its lot and expiry if it has them. The check changes nothing and says why each failing row fails.',
        )}
      </p>
    </Import>
  );
};

export const BalancesPage = () => {
  const { t } = useTranslation('retail');
  const { data, isPending, error, hasNextPage, fetchNextPage } = useBalances();
  const branches = useUnits(unitQueries, 'branch');

  const list =
    data?.pages.flatMap((page) =>
      page.items.map((item) => ({ ...item, id: `${item.productId}:${item.branchId}` })),
    ) ?? [];

  const fields: TListFilterField[] = [
    { path: 'subject.productId', label: t('product', 'Product'), type: 'product' },
    {
      path: 'subject.branchId',
      label: t('branch', 'Branch'),
      type: 'select',
      options: branches.units.map((unit) => ({ value: unit.id, label: unit.name })),
    },
  ];

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('stock-balances', 'Stock balances'), icon: IconBuildingWarehouse }]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          <OpeningImport />
        </PageHeader.End>
      </PageHeader>
      <ViewBar allLabel={t('all-balances', 'All balances')}>
        <ListFilter
          id="retail-stock-balances"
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
              <Empty.Title>{t('balances-empty', 'Nothing in stock yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'balances-empty-start',
                  'Starting out, import what each place holds now; after that, post a receipt to bring goods in.',
                )}
              </Empty.Description>
            </Empty.Header>
            <Empty.Content>
              <OpeningImport />
            </Empty.Content>
          </Empty>
        }
      />
    </PageContainer>
  );
};
