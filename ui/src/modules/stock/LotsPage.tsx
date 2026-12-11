import { unitQueries } from '@erxes/core-contract/client';
import { productSearchQueries } from '@/products/productQueries.ts';
import {
  IconBox,
  IconBuildingStore,
  IconCalendarClock,
  IconCoins,
  IconHash,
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
  RecordTableInlineCell,
  type TListFilterField,
  useFormat,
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
  TextCell,
} from '~/components/columns.tsx';
import { CursorTable } from '~/components/CursorTable.tsx';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import { orpc } from '~/orpc.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type LotRow = InferClientOutputs<Client>['stock']['lots']['items'][number] & { id: string };

const useLots = () => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.stock.lots.infiniteOptions({
      input: (cursor: number | undefined) => ({ cursor, search, filter }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
};

const ExpiryCell = ({ value }: { value: Date | null }) => {
  const { date, relative } = useFormat();

  return (
    <RecordTableInlineCell>
      {value && (
        <>
          <span>{date(value)}</span>
          <span className="text-muted-foreground">{relative(value)}</span>
        </>
      )}
    </RecordTableInlineCell>
  );
};

const columnsOf = (t: Translate): RecordTableColumnDef<LotRow>[] => [
  productMoreColumn<LotRow>(),
  {
    id: 'expiresAt',
    header: head(IconCalendarClock, t('expires-on', 'Expires on')),
    size: 220,
    cell: ({ row }) => <ExpiryCell value={row.original.expiresAt} />,
  },
  {
    id: 'product',
    header: head(IconBox, t('product', 'Product')),
    size: 280,
    cell: ({ row }) => <ProductCell id={row.original.productId} />,
  },
  {
    id: 'lotNumber',
    header: head(IconHash, t('lot-number', 'Lot number')),
    size: 160,
    cell: ({ row }) => <TextCell>{row.original.lotNumber}</TextCell>,
  },
  {
    id: 'branch',
    header: head(IconBuildingStore, t('branch', 'Branch')),
    size: 200,
    cell: ({ row }) => <BranchCell id={row.original.branchId} />,
  },
  {
    id: 'quantity',
    header: head(IconStack2, t('in-stock', 'In stock')),
    size: 120,
    cell: ({ row }) => <NumberCell value={row.original.quantity} />,
  },
  {
    id: 'value',
    header: head(IconCoins, t('value', 'Value')),
    size: 150,
    cell: ({ row }) => <MoneyCell value={row.original.value} currency={CURRENCY} />,
  },
];

const TABLE_ID = 'retail_stock_lots';

export const LotsPage = () => {
  const { t } = useTranslation('retail');
  const { data, isPending, error, hasNextPage, fetchNextPage } = useLots();
  const branches = useUnits(unitQueries, 'branch');

  const list =
    data?.pages.flatMap((page) =>
      page.items.map((item) => ({
        ...item,
        id: `${item.productId}:${item.branchId}:${item.lotNumber}`,
      })),
    ) ?? [];

  const fields: TListFilterField[] = [
    { path: 'subject.expiresAt', label: t('expires-on', 'Expires on'), type: 'date' },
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
            items={[{ label: t('lots-expiry', 'Lots and expiry'), icon: IconCalendarClock }]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ViewBar allLabel={t('all-lots', 'All lots')}>
        <ListFilter
          id="retail-stock-lots"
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
        stickyColumns={sticky('expiresAt')}
        rows={list}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('lots-empty', 'No lots in stock')}</Empty.Title>
              <Empty.Description>
                {t(
                  'lots-empty-hint',
                  'Give a receipt line its lot number and expiry date to follow it here.',
                )}
              </Empty.Description>
            </Empty.Header>
          </Empty>
        }
      />
    </PageContainer>
  );
};
