import { unitQueries } from '@erxes/core-contract/client';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { productQueries, productSearchQueries } from '@/products/productQueries.ts';
import {
  type Icon,
  IconAdjustments,
  IconArrowBarToDown,
  IconArrowBarToUp,
  IconBox,
  IconBuilding,
  IconBuildingStore,
  IconCircleCheck,
  IconLock,
  IconPlus,
  IconShoppingCartPlus,
  IconStack2,
  IconTrash,
  IconTruckDelivery,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Badge,
  Button,
  CompaniesInline,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  ProductsInline,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  type TListFilterField,
  toast,
  useConfirm,
  useFormat,
  useOpenRecord,
  useUnits,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  AnchorCell,
  BranchCell,
  head,
  moreColumn,
  NumberCell,
  RowMenu,
  sticky,
  useEditAction,
} from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import { PERMISSIONS } from '@retail/api/permissions';
import { CursorTable } from '~/components/CursorTable.tsx';
import { paths } from '~/layout/paths.ts';
import { orpc } from '~/orpc.ts';
import { useLevelSteps } from './useLevelSteps.ts';
import { STOCK_LEVEL_TYPE, type StockLevel, useStockLevels } from './useStockLevels.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const ToOrderCell = ({ value }: { value: number }) => {
  const { number } = useFormat();

  return (
    <RecordTableInlineCell className="justify-end">
      {value > 0 ? (
        <Badge variant="warning">{number(value)}</Badge>
      ) : (
        <span className="tabular-nums">{number(value)}</span>
      )}
    </RecordTableInlineCell>
  );
};

type Quantity = 'onHand' | 'reserved' | 'available' | 'onOrder' | 'minQuantity' | 'maxQuantity';

const quantity = (id: Quantity, icon: Icon, label: string): RecordTableColumnDef<StockLevel> => ({
  id,
  header: head(icon, label),
  size: 110,
  cell: ({ row }) => <NumberCell value={row.original[id]} />,
});

type Open = (level: StockLevel) => void;

const LevelMenu = ({ row }: { row: StockLevel }) => {
  const { t } = useTranslation('retail');
  const can = useCan();
  const { open } = useOpenRecord();
  const steps = useLevelSteps();
  const manage = can(PERMISSIONS.stockManage);

  const edit = useEditAction(manage, () =>
    open({ contentType: STOCK_LEVEL_TYPE, contentId: row.id }),
  );

  return (
    <RowMenu
      actions={[
        edit,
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

const columnsOf = (t: Translate, open: Open): RecordTableColumnDef<StockLevel>[] => [
  moreColumn<StockLevel>(LevelMenu),
  {
    id: 'product',
    header: head(IconBox, t('product', 'Product')),
    size: 260,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original)}>
        <ProductsInline productIds={[row.original.productId]} productQueries={productQueries} />
      </AnchorCell>
    ),
  },
  {
    id: 'branch',
    header: head(IconBuildingStore, t('branch', 'Branch')),
    size: 180,
    cell: ({ row }) => <BranchCell id={row.original.branchId} />,
  },
  quantity('onHand', IconStack2, t('on-hand', 'On hand')),
  quantity('reserved', IconLock, t('held', 'Held by orders')),
  quantity('available', IconCircleCheck, t('free', 'Free')),
  quantity('onOrder', IconTruckDelivery, t('on-order', 'On order')),
  quantity('minQuantity', IconArrowBarToDown, t('min-quantity', 'Minimum')),
  quantity('maxQuantity', IconArrowBarToUp, t('max-quantity', 'Reorder up to')),
  {
    id: 'toOrder',
    header: head(IconShoppingCartPlus, t('to-order', 'To reorder')),
    size: 120,
    cell: ({ row }) => <ToOrderCell value={row.original.toOrder} />,
  },
  {
    id: 'supplier',
    header: head(IconBuilding, t('supplier', 'Supplier')),
    size: 200,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        {row.original.supplierId && (
          <CompaniesInline contacts={contactSearchQueries} companyIds={[row.original.supplierId]} />
        )}
      </RecordTableInlineCell>
    ),
  },
];

const useReorder = () => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { confirm } = useConfirm();

  const reorder = useMutation(
    orpc.stockLevels.reorder.mutationOptions({
      onSuccess: ({ orders, transfers, skipped }) => {
        toast({
          variant: 'success',
          description: t('reordered-with-transfers', {
            orders: orders.length,
            transfers: transfers.length,
            skipped: skipped.length,
            defaultValue:
              '{{orders}} purchase orders and {{transfers}} transfers drafted; {{skipped}} products have no supplier or source',
          }),
        });

        for (const queryKey of [
          orpc.stockLevels.key(),
          orpc.purchaseOrders.key(),
          orpc.orders.key(),
        ])
          void queryClient.invalidateQueries({ queryKey });

        if (orders.length > 0) void navigate(paths.purchaseOrders);
        else if (transfers.length > 0) void navigate(paths.transfers);
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  const run = () =>
    void confirm({
      message: t(
        'reorder-confirm',
        'Draft a purchase order per supplier, or a transfer per source, for every product below its minimum?',
      ),
    }).then(() => reorder.mutate({}));

  return { run, pending: reorder.isPending };
};

const TABLE_ID = 'retail_stock_levels';

const useLevelFields = () => {
  const { t } = useTranslation('retail');
  const branches = useUnits(unitQueries, 'branch');

  const fields: TListFilterField[] = [
    { path: 'subject.belowMin', label: t('needs-reorder', 'Needs reorder'), type: 'boolean' },
    { path: 'subject.productId', label: t('product', 'Product'), type: 'product' },
    {
      path: 'subject.branchId',
      label: t('branch', 'Branch'),
      type: 'select',
      options: branches.units.map((unit) => ({ value: unit.id, label: unit.name })),
    },
    { path: 'subject.supplierId', label: t('supplier', 'Supplier'), type: 'company' },
  ];

  return { fields, loading: branches.loading };
};

export const StockLevelsPage = () => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const { fields, loading } = useLevelFields();
  const reorder = useReorder();
  const { data, isPending, error, hasNextPage, fetchNextPage } = useStockLevels();
  const list = data?.pages.flatMap((page) => page.items) ?? [];

  const can = useCan();

  const add = can(PERMISSIONS.stockManage) && (
    <Button onClick={() => openNew(STOCK_LEVEL_TYPE)}>
      <IconPlus />
      {t('add-rule', 'Add rule')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('reorder-rules', 'Reorder'), icon: IconAdjustments }]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          {can(PERMISSIONS.purchaseManage) && (
            <Button variant="secondary" disabled={reorder.pending} onClick={reorder.run}>
              <IconShoppingCartPlus />
              {t('reorder', 'Reorder')}
            </Button>
          )}
          {add}
        </PageHeader.End>
      </PageHeader>
      <ViewBar recordType={STOCK_LEVEL_TYPE} allLabel={t('all-rules', 'All rules')}>
        <ListFilter
          id="retail-stock-levels"
          recordType={STOCK_LEVEL_TYPE}
          fields={fields}
          products={productSearchQueries}
          contacts={contactSearchQueries}
          loading={loading}
          totalCount={isPending ? undefined : list.length}
          totalCapped={hasNextPage}
        />
      </ViewBar>
      <CursorTable
        tableId={TABLE_ID}
        columns={columnsOf(t, (level) =>
          open({ contentType: STOCK_LEVEL_TYPE, contentId: level.id }),
        )}
        stickyColumns={sticky('product')}
        rows={list}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('rules-empty', 'No reorder rules yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'rules-empty-hint',
                  'Give a product a minimum in a branch; below it, Reorder drafts its purchase order.',
                )}
              </Empty.Description>
            </Empty.Header>
            {add}
          </Empty>
        }
      />
    </PageContainer>
  );
};
