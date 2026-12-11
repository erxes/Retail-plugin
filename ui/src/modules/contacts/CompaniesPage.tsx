import { memberQueries } from '@erxes/core-contract/client';
import {
  IconArchive,
  IconArchiveOff,
  IconBuilding,
  IconCalendarPlus,
  IconEdit,
  IconHash,
  IconLabelFilled,
  IconMail,
  IconPhone,
  IconPlus,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  companyTitle,
  Empty,
  ListFilter,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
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
import { useContactSteps } from './useContactSteps.ts';
import { COMPANY_TYPE, type Company, useCompanies } from './useContacts.ts';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

const CompanyMenu = ({ row }: { row: Company }) => {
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
          onSelect: () => open({ contentType: COMPANY_TYPE, contentId: row.id }),
        },
        canManage && {
          value: archived ? 'restore' : 'archive',
          icon: archived ? IconArchiveOff : IconArchive,
          label: archived ? t('restore', 'Bring back') : t('archive', 'Archive'),
          onSelect: () =>
            archived ? steps.restore('company', row.id) : steps.archive('company', row.id),
        },
      ]}
    />
  );
};

const columnsOf = (t: Translate, open: (id: string) => void): RecordTableColumnDef<Company>[] => [
  moreColumn<Company>(CompanyMenu),
  {
    id: 'name',
    header: head(IconLabelFilled, t('name', 'Name')),
    size: 240,
    cell: ({ row }) => (
      <AnchorCell onOpen={() => open(row.original.id)}>{companyTitle(row.original)}</AnchorCell>
    ),
  },
  {
    id: 'register',
    header: head(IconHash, t('register-number', 'Register number')),
    size: 160,
    cell: ({ row }) => <TextCell>{row.original.registerNumber}</TextCell>,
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
    size: 220,
    cell: ({ row }) => <TextCell>{row.original.primaryEmail}</TextCell>,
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
  { path: 'subject.createdBy', label: t('added-by', 'Added by'), type: 'member' },
  { path: 'subject.createdAt', label: t('created-at', 'Created'), type: 'date' },
];

export const CompaniesPage = () => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const canManage = useCan()(PERMISSIONS.contactManage);
  const { data, isPending, error, hasNextPage, fetchNextPage } = useCompanies();
  const { rows, totalCount } = rowsOf(data);

  const addButton = canManage && (
    <Button onClick={() => openNew(COMPANY_TYPE)}>
      <IconPlus />
      {t('add-company', 'Add company')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('companies', 'Companies'), icon: IconBuilding }]} />
        </PageHeader.Start>
        <PageHeader.End>{addButton}</PageHeader.End>
      </PageHeader>
      <ViewBar recordType={COMPANY_TYPE} allLabel={t('all-companies', 'All companies')}>
        <ListFilter
          id="retail-companies"
          recordType={COMPANY_TYPE}
          fields={fieldsOf(t)}
          members={memberQueries}
          totalCount={isPending ? undefined : totalCount}
          totalCapped={false}
        />
      </ViewBar>
      <CursorTable
        tableId="retail_companies"
        columns={columnsOf(t, (id) => open({ contentType: COMPANY_TYPE, contentId: id }))}
        stickyColumns={sticky('name')}
        rows={rows}
        loading={isPending}
        error={error}
        hasNextPage={hasNextPage}
        fetchNextPage={() => void fetchNextPage()}
        empty={
          <Empty>
            <Empty.Header>
              <Empty.Title>{t('companies-empty', 'No companies yet')}</Empty.Title>
              <Empty.Description>
                {t('companies-empty-hint', 'Suppliers you buy from and the stores you sell to.')}
              </Empty.Description>
            </Empty.Header>
            {addButton}
          </Empty>
        }
      />
    </PageContainer>
  );
};
