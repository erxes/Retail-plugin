import { IconCategory, IconEdit, IconHash, IconLabelFilled, IconPlus } from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  Empty,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  useOpenRecord,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { CursorTable } from '~/components/CursorTable.tsx';
import { AnchorCell, head, moreColumn, RowMenu, sticky, TextCell } from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import { PRODUCT_CATEGORY_TYPE, type ProductCategory, useCategories } from './useProducts.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const CategoryMenu = ({ row }: { row: ProductCategory }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();

  return (
    <RowMenu
      actions={[
        {
          value: 'edit',
          icon: IconEdit,
          label: t('edit', 'Edit'),
          onSelect: () => open({ contentType: PRODUCT_CATEGORY_TYPE, contentId: row.id }),
        },
      ]}
    />
  );
};

const columnsOf = (
  t: Translate,
  nameOf: (id: string | null) => string | undefined,
  open: (id: string) => void,
): RecordTableColumnDef<ProductCategory>[] => [
  moreColumn<ProductCategory>(CategoryMenu),
  {
    id: 'name',
    header: head(IconLabelFilled, t('name', 'Name')),
    size: 260,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original.id)}>{row.original.name}</AnchorCell>
    ),
  },
  {
    id: 'code',
    header: head(IconHash, t('code', 'Code')),
    size: 140,
    cell: ({ row }) => <TextCell>{row.original.code}</TextCell>,
  },
  {
    id: 'parent',
    header: head(IconCategory, t('parent-category', 'Under')),
    size: 220,
    cell: ({ row }) => <TextCell muted>{nameOf(row.original.parentId)}</TextCell>,
  },
];

export const CategoriesPage = () => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const canManage = useCan()(PERMISSIONS.productManage);
  const { data, isPending, error } = useCategories();
  const rows = data?.data ?? [];
  const nameOf = (id: string | null) => rows.find((category) => category.id === id)?.name;

  const addButton = canManage && (
    <Button onClick={() => openNew(PRODUCT_CATEGORY_TYPE)}>
      <IconPlus />
      {t('add-category', 'Add category')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('product-categories', 'Categories'), icon: IconCategory }]}
          />
        </PageHeader.Start>
        <PageHeader.End>{addButton}</PageHeader.End>
      </PageHeader>
      <CursorTable
        tableId="retail_product_categories"
        columns={columnsOf(t, nameOf, (id) =>
          open({ contentType: PRODUCT_CATEGORY_TYPE, contentId: id }),
        )}
        stickyColumns={sticky('name')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={false}
        fetchNextPage={() => undefined}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('categories-empty', 'No categories yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'categories-empty-hint',
                  'Group products so they are easy to find and report on.',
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
