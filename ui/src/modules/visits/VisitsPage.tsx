import { contactQueries, contactSearchQueries, memberQueries } from '@erxes/core-contract/client';
import {
  IconBuildingStore,
  IconCalendar,
  IconCircleCheck,
  IconCircleDot,
  IconClockPause,
  IconListCheck,
  IconMapPin,
  IconMapPinCheck,
  IconPlus,
  IconTrash,
  IconUser,
} from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  ContactLink,
  Empty,
  DisplayMenu,
  ListFilter,
  MemberInline,
  PageContainer,
  PageHeader,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  type TListFilterField,
  useFormat,
  useMeId,
  useListDisplay,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import {
  AnchorCell,
  head,
  moreColumn,
  RowMenu,
  sticky,
  useEditAction,
} from '~/components/columns.tsx';
import { useCan } from '~/components/useCan.ts';
import { CursorTable } from '~/components/CursorTable.tsx';
import {
  STORE_VISIT_TYPE,
  type StoreVisit,
  useVisits,
  VISIT_STATUS_INFO,
  VISIT_STATUSES,
  VisitStatusBadge,
} from './useVisits.tsx';
import { useVisitSteps } from './useVisitSteps.ts';
import { VisitsBoard, VISITS_DISPLAY } from './VisitsBoard.tsx';

type Translate = ReturnType<typeof useTranslation<'retail'>>['t'];

type Row = Omit<StoreVisit, 'checks'>;

const ProgressCell = ({ visit }: { visit: Row }) => (
  <RecordTableInlineCell className="justify-end">
    <span className="tabular-nums">
      {visit.checksDone} / {visit.checksTotal}
    </span>
  </RecordTableInlineCell>
);

const DayCell = ({ visit, onOpen }: { visit: Row; onOpen: () => void }) => (
  <AnchorCell onOpen={onOpen}>{useFormat().date(visit.plannedAt)}</AnchorCell>
);

type Open = (visit: Row) => void;

const VisitMenu = ({ row }: { row: Row }) => {
  const { t } = useTranslation('retail');
  const can = useCan();
  const me = useMeId(memberQueries);
  const { open } = useOpenRecord();
  const steps = useVisitSteps();
  const manage = can(PERMISSIONS.visitManage);
  const works = can(PERMISSIONS.visitWork) && (row.assignedTo === me || manage);
  const planned = row.status === 'planned';

  const edit = useEditAction(planned && manage, () =>
    open({ contentType: STORE_VISIT_TYPE, contentId: row.id }),
  );

  return (
    <RowMenu
      actions={[
        edit,
        planned &&
          works && {
            value: 'check-in',
            icon: IconMapPinCheck,
            label: t('check-in', 'Check in'),
            onSelect: () => steps.checkIn(row.id),
          },
        row.status === 'in_progress' &&
          works && {
            value: 'complete',
            icon: IconCircleCheck,
            label: t('complete-visit', 'Complete'),
            onSelect: () => steps.complete(row.id),
          },
        planned &&
          manage && {
            value: 'miss',
            icon: IconClockPause,
            label: t('mark-missed', 'Missed'),
            onSelect: () => steps.miss(row.id),
          },
        planned &&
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

const columnsOf = (t: Translate, open: Open): RecordTableColumnDef<Row>[] => [
  moreColumn<Row>(VisitMenu),
  {
    id: 'plannedAt',
    header: head(IconCalendar, t('planned-on', 'Planned on')),
    size: 150,
    cell: ({ row }) => <DayCell visit={row.original} onOpen={() => open(row.original)} />,
  },
  {
    id: 'store',
    header: head(IconBuildingStore, t('store', 'Store')),
    size: 260,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <ContactLink
          contentType="core:company"
          contentId={row.original.storeId}
          contacts={contactQueries}
        />
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'assignedTo',
    header: head(IconUser, t('merchandiser', 'Merchandiser')),
    size: 220,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <MemberInline memberId={row.original.assignedTo} members={memberQueries} />
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'status',
    header: head(IconCircleDot, t('status', 'Status')),
    size: 140,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <VisitStatusBadge status={row.original.status} />
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'checks',
    header: head(IconListCheck, t('checklist', 'Checklist')),
    size: 120,
    cell: ({ row }) => <ProgressCell visit={row.original} />,
  },
];

const fieldsOf = (t: Translate): TListFilterField[] => [
  { path: 'subject.plannedAt', label: t('planned-on', 'Planned on'), type: 'date' },
  { path: 'subject.assignedTo', label: t('merchandiser', 'Merchandiser'), type: 'member' },
  {
    path: 'subject.status',
    label: t('status', 'Status'),
    type: 'select',
    options: VISIT_STATUSES.map((status) => ({
      value: status,
      label: t(VISIT_STATUS_INFO[status].key, VISIT_STATUS_INFO[status].label),
    })),
  },
  { path: 'subject.storeId', label: t('store', 'Store'), type: 'company' },
];

const TABLE_ID = 'retail_store_visits';

export const VisitsPage = () => {
  const { t } = useTranslation('retail');
  const [display] = useListDisplay(VISITS_DISPLAY);
  const { open, openNew } = useOpenRecord();
  const { data, isPending, error, hasNextPage, fetchNextPage } = useVisits();
  const list = data?.pages.flatMap((page) => page.items) ?? [];

  const add = (
    <Button onClick={() => openNew(STORE_VISIT_TYPE)}>
      <IconPlus />
      {t('plan-visit', 'Plan visit')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('store-visits', 'Store visits'), icon: IconMapPin }]} />
        </PageHeader.Start>
        <PageHeader.End>{add}</PageHeader.End>
      </PageHeader>
      <ViewBar recordType={STORE_VISIT_TYPE} allLabel={t('all-visits', 'All visits')}>
        <ListFilter
          id="retail-store-visits"
          recordType={STORE_VISIT_TYPE}
          fields={fieldsOf(t)}
          members={memberQueries}
          contacts={contactSearchQueries}
          totalCount={isPending ? undefined : list.length}
          totalCapped={hasNextPage}
        >
          <DisplayMenu list={VISITS_DISPLAY} />
        </ListFilter>
      </ViewBar>
      {display === 'board' ? (
        <VisitsBoard />
      ) : (
        <CursorTable
          tableId={TABLE_ID}
          columns={columnsOf(t, (visit) =>
            open({ contentType: STORE_VISIT_TYPE, contentId: visit.id }),
          )}
          stickyColumns={sticky('plannedAt')}
          rows={list}
          loading={isPending}
          error={error}
          hasNextPage={hasNextPage}
          fetchNextPage={() => void fetchNextPage()}
          empty={
            <Empty>
              <Empty.Header>
                <Empty.Title>{t('visits-empty', 'No store visits yet')}</Empty.Title>
                <Empty.Description>
                  {t(
                    'visits-empty-hint',
                    'Plan a merchandiser’s visit to a store with the things to check there.',
                  )}
                </Empty.Description>
              </Empty.Header>
              {add}
            </Empty>
          }
        />
      )}
    </PageContainer>
  );
};
