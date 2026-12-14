import { memberQueries } from '@erxes/core-contract/client';
import {
  IconBuildingWarehouse,
  IconCategory,
  IconDoorEnter,
  IconPackage,
} from '@tabler/icons-react';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  CommandBar,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  RecordTable,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  Select,
  type TListFilterField,
  toast,
  useListFilterParams,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { PERMISSIONS } from '@retail/api/permissions';
import { head, ProductCell } from '~/components/columns.tsx';
import { CursorTable } from '~/components/CursorTable.tsx';
import { useCan } from '~/components/useCan.ts';
import { paths } from '~/layout/paths.ts';
import { orpc } from '~/orpc.ts';
import { gatesOf, type Place, usePlace, usePlaces, usePlacesRefresh } from './usePlaces.ts';

interface Row {
  id: string;
  productId: string;
  gateBranchId: string | null;
}

const UNPLACED = 'unplaced';

const NOTHING_PICKED: string = '';

const usePlacement = (warehouseBranchId: string) => {
  const { filter, search } = useListFilterParams();

  return useInfiniteQuery(
    orpc.productPlaces.list.infiniteOptions({
      input: (cursor: number | undefined) => ({ warehouseBranchId, cursor, search, filter }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
};

const GateCell = ({ id, gates }: { id: string | null; gates: Place[] }) => {
  const { t } = useTranslation('retail');

  return (
    <RecordTableInlineCell variant={id ? 'default' : 'muted'}>
      {gates.find((gate) => gate.branchId === id)?.name ?? t('unplaced', 'Unplaced')}
    </RecordTableInlineCell>
  );
};

const columnsOf = (t: ReturnType<typeof useTranslation<'retail'>>['t'], gates: Place[]) =>
  [
    RecordTable.checkboxColumnOf<Row>(),
    {
      id: 'product',
      header: head(IconPackage, t('product', 'Product')),
      size: 320,
      cell: ({ row }) => <ProductCell id={row.original.productId} />,
    },
    {
      id: 'gate',
      header: head(IconDoorEnter, t('gate', 'Gate')),
      size: 220,
      cell: ({ row }) => <GateCell id={row.original.gateBranchId} gates={gates} />,
    },
  ] satisfies RecordTableColumnDef<Row>[];

/** The bar under a selection: move the picked products to a gate, or off every gate. */
const MoveBar = ({ warehouseBranchId, gates }: { warehouseBranchId: string; gates: Place[] }) => {
  const { t } = useTranslation('retail');
  const refresh = usePlacesRefresh();
  const { table } = RecordTable.useRecordTable();

  const picked = RecordTable.useRecordTableState((state) =>
    Object.entries(state.rowSelection)
      .filter(([, on]) => on)
      .map(([id]) => id),
  );

  const move = useMutation(
    orpc.productPlaces.set.mutationOptions({
      onSuccess: ({ count }) => {
        refresh();
        table.resetRowSelection();
        toast({ title: t('moved', { count, defaultValue: '{{count}} moved' }) });
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  return (
    <CommandBar open={picked.length > 0}>
      <CommandBar.Bar>
        <CommandBar.Value onClose={() => table.resetRowSelection()}>
          {t('selected', { count: picked.length, defaultValue: '{{count}} selected' })}
        </CommandBar.Value>
        <Select
          value={NOTHING_PICKED}
          onValueChange={(next) =>
            move.mutate({
              warehouseBranchId,
              gateBranchId: next === UNPLACED || typeof next !== 'string' ? null : next,
              productIds: picked,
            })
          }
        >
          <Select.Trigger className="w-56" aria-label={t('move-to-gate', 'Move to a gate')}>
            <Select.Value placeholder={t('move-to-gate', 'Move to a gate')} />
          </Select.Trigger>
          <Select.Content>
            {gates.map((gate) => (
              <Select.Item key={gate.branchId} value={gate.branchId}>
                {gate.name}
              </Select.Item>
            ))}
            <Select.Item value={UNPLACED}>{t('unplaced', 'Unplaced')}</Select.Item>
          </Select.Content>
        </Select>
      </CommandBar.Bar>
    </CommandBar>
  );
};

const usePlacementFields = (warehouseBranchId: string, gates: Place[]): TListFilterField[] => {
  const { t } = useTranslation('retail');

  return [
    {
      path: 'subject.gateBranchId',
      label: t('gate', 'Gate'),
      type: 'select',
      icon: IconDoorEnter,
      options: [
        ...gates.map((gate) => ({ value: gate.branchId, label: gate.name })),
        { value: warehouseBranchId, label: t('unplaced', 'Unplaced') },
      ],
    },
  ];
};

export const PlacementPage = () => {
  const { t } = useTranslation('retail');
  const warehouseBranchId = useParams().branchId ?? '';
  const warehouse = usePlace(warehouseBranchId).data;
  const gates = gatesOf(usePlaces().data?.items ?? [], warehouseBranchId);
  const moves = useCan()(PERMISSIONS.placeManage);
  const { data, isPending, error, hasNextPage, fetchNextPage } = usePlacement(warehouseBranchId);

  const rows: Row[] = (data?.pages.flatMap((page) => page.items) ?? []).map((row) => ({
    id: row.productId,
    productId: row.productId,
    gateBranchId: row.gateBranchId,
  }));

  const fields = usePlacementFields(warehouseBranchId, gates);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              {
                label: t('places', 'Warehouses and stores'),
                icon: IconBuildingWarehouse,
                to: paths.places,
              },
              { label: warehouse?.name ?? '' },
              { label: t('product-placement', 'Product placement'), icon: IconCategory },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <ViewBar allLabel={t('all-products', 'All products')}>
        <ListFilter
          id="retail-placement"
          fields={fields}
          members={memberQueries}
          totalCount={isPending ? undefined : rows.length}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_placement"
        columns={columnsOf(t, gates)}
        stickyColumns={['product']}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('placement-empty', 'No products here')}</Empty.Title>
              <Empty.Description>
                {t(
                  'placement-empty-hint',
                  'Products of the catalog show here with the gate they sit at.',
                )}
              </Empty.Description>
            </Empty.Header>
          </Empty>
        }
      >
        {moves && <MoveBar warehouseBranchId={warehouseBranchId} gates={gates} />}
      </CursorTable>
    </PageContainer>
  );
};
