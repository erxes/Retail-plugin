import { memberQueries } from '@erxes/core-contract/client';
import {
  IconArchive,
  IconArchiveOff,
  IconBuilding,
  IconCalendarPlus,
  IconEdit,
  IconLabelFilled,
  IconMail,
  IconPhone,
  IconPlus,
  IconUsers,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  CompaniesInline,
  customerTitle,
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
  AnchorCell,
  DateCell,
  head,
  moreColumn,
  RowMenu,
  sticky,
  TextCell,
} from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import { contactSearchQueries } from './contactQueries.ts';
import { useContactSteps } from './useContactSteps.ts';
import { CUSTOMER_TYPE, type Customer, useCustomers } from './useContacts.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const CustomerMenu = ({ row }: { row: Customer }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const steps = useContactSteps();
  const canManage = useCan()(PERMISSIONS.contactManage);
  const archived = row.status === 'archived';

  return (
    <RowMenu
      actions={[
        {
          value: 'edit',
          icon: IconEdit,
          label: t('edit', 'Edit'),
          onSelect: () => open({ contentType: CUSTOMER_TYPE, contentId: row.id }),
        },
        canManage && {
          value: archived ? 'restore' : 'archive',
          icon: archived ? IconArchiveOff : IconArchive,
          label: archived ? t('restore', 'Bring back') : t('archive', 'Archive'),
          onSelect: () =>
            archived ? steps.restore('customer', row.id) : steps.archive('customer', row.id),
        },
      ]}
    />
  );
};

const columnsOf = (t: Translate, open: (id: string) => void): RecordTableColumnDef<Customer>[] => [
  moreColumn<Customer>(CustomerMenu),
  {
    id: 'name',
    header: head(IconLabelFilled, t('name', 'Name')),
    size: 220,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original.id)}>{customerTitle(row.original)}</AnchorCell>
    ),
  },
  {
    id: 'phone',
    header: head(IconPhone, t('phone', 'Phone')),
    size: 160,
    cell: ({ row }) => <TextCell>{row.original.primaryPhone}</TextCell>,
  },
  {
    id: 'email',
    header: head(IconMail, t('email', 'Email')),
    size: 240,
    cell: ({ row }) => <TextCell>{row.original.primaryEmail}</TextCell>,
  },
  {
    id: 'company',
    header: head(IconBuilding, t('company', 'Company')),
    size: 200,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        {row.original.companyId && (
          <CompaniesInline companyIds={[row.original.companyId]} contacts={contactSearchQueries} />
        )}
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'createdAt',
    header: head(IconCalendarPlus, t('created-at', 'Created')),
    size: 130,
    cell: ({ row }) => <DateCell value={row.original.createdAt} />,
  },
];

const fieldsOf = (t: Translate): TListFilterField[] => [
  {
    path: 'subject.status',
    label: t('status', 'Status'),
    type: 'select',
    options: [
      { value: 'active', label: t('active', 'Active') },
      { value: 'archived', label: t('archived', 'Archived') },
    ],
  },
  { path: 'subject.companyId', label: t('company', 'Company'), type: 'company' },
  { path: 'subject.createdBy', label: t('added-by', 'Added by'), type: 'member' },
  { path: 'subject.createdAt', label: t('created-at', 'Created'), type: 'date' },
];

export const CustomersPage = () => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const canManage = useCan()(PERMISSIONS.contactManage);
  const { data, isPending, error, hasNextPage, fetchNextPage } = useCustomers();
  const { rows, totalCount } = rowsOf(data);

  const addButton = canManage && (
    <Button onClick={() => openNew(CUSTOMER_TYPE)}>
      <IconPlus />
      {t('add-customer', 'Add customer')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('customers', 'Customers'), icon: IconUsers }]} />
        </PageHeader.Start>
        <PageHeader.End>{addButton}</PageHeader.End>
      </PageHeader>
      <ViewBar recordType={CUSTOMER_TYPE} allLabel={t('all-customers', 'All customers')}>
        <ListFilter
          id="retail-customers"
          recordType={CUSTOMER_TYPE}
          fields={fieldsOf(t)}
          members={memberQueries}
          contacts={contactSearchQueries}
          totalCount={isPending ? undefined : totalCount}
          totalCapped={false}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_customers"
        columns={columnsOf(t, (id) => open({ contentType: CUSTOMER_TYPE, contentId: id }))}
        stickyColumns={sticky('name')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('customers-empty', 'No customers yet')}</Empty.Title>
              <Empty.Description>
                {t(
                  'customers-empty-hint',
                  'The people who buy from your stores, with their points and orders.',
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
