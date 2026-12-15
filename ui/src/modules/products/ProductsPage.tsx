import { memberQueries } from '@erxes/core-contract/client';
import {
  IconArchive,
  IconArchiveOff,
  IconBarcode,
  IconCategory,
  IconCurrencyDollar,
  IconEdit,
  IconHash,
  IconLabelFilled,
  IconPackage,
  IconPlus,
  IconRuler,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Badge,
  Button,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  type TListFilterField,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { rowsOf } from '~/components/coreCursor.ts';
import { CursorTable } from '~/components/CursorTable.tsx';
import {
  head,
  MinorMoneyCell,
  moreColumn,
  RowMenu,
  sticky,
  TextCell,
} from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import { PRODUCT_UNITS, UNIT_LABELS } from './units.ts';
import { PRODUCT_TYPE, type Product, useCategories, useProducts } from './useProducts.ts';
import { useProductSteps } from './useProductSteps.ts';
import { CURRENCY } from '~/components/currency.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const ProductMenu = ({ row }: { row: Product }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const steps = useProductSteps();
  const canManage = useCan()(PERMISSIONS.productManage);
  const archived = row.status === 'archived';

  return (
    <RowMenu
      actions={[
        {
          value: 'edit',
          icon: IconEdit,
          label: t('edit', 'Edit'),
          onSelect: () => open({ contentType: PRODUCT_TYPE, contentId: row.id }),
        },
        canManage && {
          value: archived ? 'restore' : 'archive',
          icon: archived ? IconArchiveOff : IconArchive,
          label: archived ? t('restore', 'Bring back') : t('archive', 'Archive'),
          onSelect: () => (archived ? steps.restore(row.id) : steps.archive(row.id)),
        },
      ]}
    />
  );
};

const CategoryCell = ({ id }: { id: string | null }) => {
  const categories = useCategories().data?.data;

  return (
    <TextCell muted>{categories?.find((category) => category.id === id)?.name ?? null}</TextCell>
  );
};

const NameCell = ({ product, onOpen }: { product: Product; onOpen: () => void }) => {
  const { t } = useTranslation('retail');

  return (
    <RecordTableInlineCell>
      <RecordTableInlineCell.Anchor onClick={onOpen}>{product.name}</RecordTableInlineCell.Anchor>
      {product.status === 'archived' && (
        <Badge variant="secondary">{t('archived', 'Archived')}</Badge>
      )}
    </RecordTableInlineCell>
  );
};

const columnsOf = (t: Translate, open: (id: string) => void): RecordTableColumnDef<Product>[] => [
  moreColumn<Product>(ProductMenu),
  {
    id: 'name',
    header: head(IconLabelFilled, t('name', 'Name')),
    size: 260,
    cell: ({ row }) => <NameCell product={row.original} onOpen={() => open(row.original.id)} />,
  },
  {
    id: 'code',
    header: head(IconHash, t('code', 'Code')),
    size: 140,
    cell: ({ row }) => <TextCell>{row.original.code}</TextCell>,
  },
  {
    id: 'barcode',
    header: head(IconBarcode, t('barcode', 'Barcode')),
    size: 160,
    cell: ({ row }) => <TextCell muted>{row.original.barcode}</TextCell>,
  },
  {
    id: 'category',
    header: head(IconCategory, t('category', 'Category')),
    size: 200,
    cell: ({ row }) => <CategoryCell id={row.original.categoryId} />,
  },
  {
    id: 'unit',
    header: head(IconRuler, t('unit', 'Unit')),
    size: 120,
    cell: ({ row }) => <TextCell muted>{t(...UNIT_LABELS[row.original.unit])}</TextCell>,
  },
  {
    id: 'price',
    header: head(IconCurrencyDollar, t('price', 'Price')),
    size: 140,
    cell: ({ row }) => (
      <MinorMoneyCell value={row.original.price} currency={row.original.currency} />
    ),
  },
];

const useFields = (): TListFilterField[] => {
  const { t } = useTranslation('retail');
  const categories = useCategories().data?.data ?? [];

  return [
    {
      path: 'subject.categoryId',
      label: t('category', 'Category'),
      type: 'select',
      options: categories.map((category) => ({ value: category.id, label: category.name })),
    },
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
      path: 'subject.unit',
      label: t('unit', 'Unit'),
      type: 'select',
      options: PRODUCT_UNITS.map((unit) => ({ value: unit, label: t(...UNIT_LABELS[unit]) })),
    },
    { path: 'subject.price', label: t('price', 'Price'), type: 'number', currency: CURRENCY },
    { path: 'subject.createdAt', label: t('created', 'Created'), type: 'date' },
  ];
};

export const ProductsPage = () => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const canManage = useCan()(PERMISSIONS.productManage);
  const { data, isPending, error, hasNextPage, fetchNextPage } = useProducts();
  const { rows, totalCount } = rowsOf(data);

  const addButton = canManage && (
    <Button onClick={() => openNew(PRODUCT_TYPE)}>
      <IconPlus />
      {t('add-product', 'Add product')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('products', 'Products'), icon: IconPackage }]} />
        </PageHeader.Start>
        <PageHeader.End>{addButton}</PageHeader.End>
      </PageHeader>
      <ViewBar recordType={PRODUCT_TYPE} allLabel={t('all-products', 'All products')}>
        <ListFilter
          id="retail-products"
          recordType={PRODUCT_TYPE}
          fields={useFields()}
          members={memberQueries}
          totalCount={isPending ? undefined : totalCount}
          totalCapped={false}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_products"
        columns={columnsOf(t, (id) => open({ contentType: PRODUCT_TYPE, contentId: id }))}
        stickyColumns={sticky('name')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('products-empty', 'No products yet')}</Empty.Title>
              <Empty.Description>
                {t('products-empty-hint', 'The goods your stores sell and stock.')}
              </Empty.Description>
            </Empty.Header>
            {addButton}
          </Empty>
        }
      />
    </PageContainer>
  );
};
