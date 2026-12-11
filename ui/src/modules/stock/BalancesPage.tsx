import { unitQueries } from '@erxes/core-contract/client';
import { productSearchQueries } from '@/products/productQueries.ts';
import {
  IconBox,
  IconBuildingStore,
  IconBuildingWarehouse,
  IconCircleCheck,
  IconCoins,
  IconLock,
  IconStack2,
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
  useUnits,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import {
  BranchCell,
  head,
  MoneyCell,
  productMoreColumn,
  NumberCell,
  ProductCell,
  sticky,
} from '~/components/columns.tsx';
import { CursorTable } from '~/components/CursorTable.tsx';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import { orpc } from '~/orpc.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Balance = InferClientOutputs<Client>['stock']['balances']['items'][number] & { id: string };

const useBalances = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.stock.balances.infiniteOptions({
      input: (cursor: string | undefined) => ({ cursor, search, filter }),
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
    cell: ({ row }) => <ProductCell id={row.original.productId} />,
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
    cell: ({ row }) => <NumberCell value={row.original.quantity} />,
  },
  {
    id: 'reserved',
    header: head(IconLock, t('held', 'Held by orders')),
    size: 130,
    cell: ({ row }) => <NumberCell value={row.original.reserved} />,
  },
  {
    id: 'free',
    header: head(IconCircleCheck, t('free', 'Free')),
    size: 130,
    cell: ({ row }) => <NumberCell value={row.original.quantity - row.original.reserved} />,
  },
  {
    id: 'value',
    header: head(IconCoins, t('value', 'Value')),
    size: 160,
    cell: ({ row }) => <MoneyCell value={row.original.value} currency={CURRENCY} />,
  },
];

const TABLE_ID = 'retail_stock_balances';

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
                {t('balances-empty-hint', 'Post a receipt to bring goods into a branch.')}
              </Empty.Description>
            </Empty.Header>
          </Empty>
        }
      />
    </PageContainer>
  );
};
