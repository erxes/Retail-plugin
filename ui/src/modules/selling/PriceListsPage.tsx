import { unitQueries } from '@erxes/core-contract/client';
import {
  IconArchive,
  IconArchiveOff,
  IconBuildingStore,
  IconCalendarEvent,
  IconCircleDot,
  IconLabelFilled,
  IconListNumbers,
  IconPlus,
  IconTags,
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
  useFormat,
  useOpenRecord,
  useUnits,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { rowsOf } from '~/components/coreCursor.ts';
import { CursorTable } from '~/components/CursorTable.tsx';
import {
  AnchorCell,
  BranchCell,
  head,
  moreColumn,
  NumberCell,
  RowMenu,
  StateCell,
  sticky,
  TextCell,
  useEditAction,
} from '~/components/columns.tsx';
import { dayBefore } from '~/components/days.ts';
import { useCan } from '~/components/useCan.ts';
import { PRICE_LIST_TYPE, type PriceListRow, usePriceLists } from './useOrders.ts';
import { useSellingSteps } from './useSellingSteps.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const ListMenu = ({ row }: { row: PriceListRow }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const steps = useSellingSteps();
  const canManage = useCan()(PERMISSIONS.priceManage);
  const archived = row.status === 'archived';

  const edit = useEditAction(canManage, () =>
    open({ contentType: PRICE_LIST_TYPE, contentId: row.id }),
  );

  return (
    <RowMenu
      actions={[
        edit,
        canManage && {
          value: archived ? 'restore' : 'archive',
          icon: archived ? IconArchiveOff : IconArchive,
          label: archived ? t('restore', 'Bring back') : t('archive', 'Archive'),
          onSelect: () => (archived ? steps.restoreList(row.id) : steps.archiveList(row.id)),
        },
      ]}
    />
  );
};

const WhenCell = ({ list }: { list: PriceListRow }) => {
  const { t } = useTranslation('retail');
  const { date } = useFormat();

  if (!list.startsAt && !list.endsAt) return <TextCell muted>{t('always', 'Always')}</TextCell>;

  return (
    <TextCell muted>
      {[list.startsAt, dayBefore(list.endsAt)]
        .map((value) => (value ? date(value) : '…'))
        .join(' – ')}
    </TextCell>
  );
};

const columnsOf = (
  t: Translate,
  open: (id: string) => void,
): RecordTableColumnDef<PriceListRow>[] => [
  moreColumn<PriceListRow>(ListMenu),
  {
    id: 'name',
    header: head(IconLabelFilled, t('name', 'Name')),
    size: 260,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original.id)}>{row.original.name}</AnchorCell>
    ),
  },
  {
    id: 'status',
    header: head(IconCircleDot, t('status', 'Status')),
    size: 120,
    cell: ({ row }) => <StateCell value={row.original.status} />,
  },
  {
    id: 'branch',
    header: head(IconBuildingStore, t('branch', 'Branch')),
    size: 200,
    cell: ({ row }) =>
      row.original.branchId ? (
        <BranchCell id={row.original.branchId} />
      ) : (
        <TextCell muted>{t('all-branches', 'All branches')}</TextCell>
      ),
  },
  {
    id: 'when',
    header: head(IconCalendarEvent, t('when', 'When')),
    size: 220,
    cell: ({ row }) => <WhenCell list={row.original} />,
  },
  {
    id: 'items',
    header: head(IconListNumbers, t('prices', 'Prices')),
    size: 110,
    cell: ({ row }) => <NumberCell value={row.original.itemCount} />,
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
      options: [
        { value: 'active', label: t('active', 'Active') },
        { value: 'archived', label: t('archived', 'Archived') },
      ],
    },
    {
      path: 'subject.branchId',
      label: t('branch', 'Branch'),
      type: 'select',
      options: branches.units.map((unit) => ({ value: unit.id, label: unit.name })),
    },
    { path: 'subject.startsAt', label: t('starts', 'Starts'), type: 'date' },
    { path: 'subject.endsAt', label: t('ends', 'Ends'), type: 'date' },
  ];
};

export const PriceListsPage = () => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const canManage = useCan()(PERMISSIONS.priceManage);
  const { data, isPending, error, hasNextPage, fetchNextPage } = usePriceLists();
  const { rows, totalCount } = rowsOf(data);

  const addButton = canManage && (
    <Button onClick={() => openNew(PRICE_LIST_TYPE)}>
      <IconPlus />
      {t('add-price-list', 'Add price list')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('price-lists', 'Price lists'), icon: IconTags }]} />
        </PageHeader.Start>
        <PageHeader.End>{addButton}</PageHeader.End>
      </PageHeader>
      <ViewBar allLabel={t('all-price-lists', 'All price lists')}>
        <ListFilter
          id="retail-price-lists"
          fields={useFields()}
          totalCount={isPending ? undefined : totalCount}
          totalCapped={false}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_price_lists"
        columns={columnsOf(t, (id) => open({ contentType: PRICE_LIST_TYPE, contentId: id }))}
        stickyColumns={sticky('name')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('price-lists-empty', 'No price lists yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'price-lists-empty-hint',
                  'Promotions and case prices that beat the shelf price for a while.',
                )}
              </Empty.Description>
            </Empty.Header>
            {addButton}
          </Empty>
        }
      />
    </PageContainer>
  );
};
