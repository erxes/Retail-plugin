import { memberQueries } from '@erxes/core-contract/client';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import {
  IconBuildingStore,
  IconCalendar,
  IconCircleCheck,
  IconCircleDot,
  IconClockPause,
  IconMapPin,
  IconNote,
  IconTrash,
  IconUser,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Checkbox,
  CompaniesInline,
  MemberInline,
  PanelField,
  PanelSection,
  Skeleton,
  Spinner,
  toast,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
  useMeId,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { orpc } from '~/orpc.ts';
import { type StoreVisit, useVisit, VisitStatusBadge } from './useVisits.tsx';
import { useVisitSteps } from './useVisitSteps.ts';
import { VisitForm } from './VisitForm.tsx';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';

export const VisitNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <VisitForm onSaved={(visit) => onCreated(visit.id)} onCancel={onCancel} />
);

export const VisitTitle = ({ contentId }: TRecordSlotProps) => {
  const visit = useVisit(contentId);

  if (visit.isPending) return <Skeleton className="h-4 w-32" />;

  if (!visit.data) return <span className="truncate">{visit.error?.message}</span>;

  return (
    <span className="truncate">
      <CompaniesInline companyIds={[visit.data.storeId]} contacts={contactSearchQueries} />
    </span>
  );
};

const VisitFields = ({ visit }: { visit: StoreVisit }) => {
  const { t } = useTranslation('retail');
  const { date, dateTime } = useFormat();

  return (
    <PanelSection title={t('visit', 'Visit')}>
      <PanelField label={t('status', 'Status')} icon={IconCircleDot}>
        <span className="px-2">
          <VisitStatusBadge status={visit.status} />
        </span>
      </PanelField>
      <PanelField label={t('store', 'Store')} icon={IconBuildingStore} cell={false}>
        <CompaniesInline companyIds={[visit.storeId]} contacts={contactSearchQueries} />
      </PanelField>
      <PanelField label={t('merchandiser', 'Merchandiser')} icon={IconUser}>
        <span className="px-2 text-xs">
          <MemberInline memberId={visit.assignedTo} members={memberQueries} />
        </span>
      </PanelField>
      <PanelField label={t('planned-on', 'Planned on')} icon={IconCalendar}>
        <span className="px-2 text-xs">{date(visit.plannedAt)}</span>
      </PanelField>
      {visit.checkedInAt && (
        <PanelField label={t('checked-in', 'Checked in')} icon={IconMapPin}>
          <span className="px-2 text-xs">{dateTime(visit.checkedInAt)}</span>
        </PanelField>
      )}
      {visit.completedAt && (
        <PanelField label={t('completed', 'Completed')} icon={IconCircleCheck}>
          <span className="px-2 text-xs">{dateTime(visit.completedAt)}</span>
        </PanelField>
      )}
      {visit.note && (
        <PanelField label={t('note', 'Note')} icon={IconNote}>
          <span className="px-2 text-xs">{visit.note}</span>
        </PanelField>
      )}
    </PanelSection>
  );
};

const useWorks = (assignedTo: string | undefined) => {
  const can = useCan();
  const me = useMeId(memberQueries);

  return can(PERMISSIONS.visitWork) && (assignedTo === me || can(PERMISSIONS.visitManage));
};

const Checklist = ({ visit }: { visit: StoreVisit }) => {
  const { t } = useTranslation('retail');
  const queryClient = useQueryClient();
  const works = useWorks(visit.assignedTo);
  const open = visit.status === 'in_progress' && works;

  const check = useMutation(
    orpc.visits.check.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: orpc.visits.key() }),
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  return (
    <PanelSection
      title={t('checklist-progress', {
        done: visit.checksDone,
        total: visit.checksTotal,
        defaultValue: 'Checklist {{done}}/{{total}}',
      })}
    >
      <ul className="flex flex-col gap-2">
        {visit.checks.map((item) => (
          <li key={item.id} className="flex items-start gap-2 text-xs">
            <Checkbox
              id={`visit-check-${item.id}`}
              checked={item.done}
              disabled={!open || check.isPending}
              onCheckedChange={(done) => check.mutate({ id: visit.id, checkId: item.id, done })}
            />
            <label htmlFor={`visit-check-${item.id}`} className="flex flex-col gap-0.5">
              <span>{item.label}</span>
              {item.note && <span className="text-muted-foreground">{item.note}</span>}
            </label>
          </li>
        ))}
      </ul>
      {!open && visit.status === 'planned' && (
        <p className="text-xs text-muted-foreground">
          {t('checklist-hint', 'Check in at the store to tick the checklist.')}
        </p>
      )}
    </PanelSection>
  );
};

export const VisitDetail = ({ contentId }: TRecordSlotProps) => {
  const visit = useVisit(contentId);
  const manages = useCan()(PERMISSIONS.visitManage);

  if (visit.isPending) return <Spinner area="lg" />;

  if (visit.isError)
    return (
      <p role="alert" className="p-3 text-xs text-destructive">
        {visit.error.message}
      </p>
    );

  if (manages && visit.data.status === 'planned')
    return (
      <VisitForm
        key={visit.data.updatedAt.toISOString()}
        visit={visit.data}
        before={<Checklist visit={visit.data} />}
      />
    );

  return (
    <DetailScroll>
      <VisitFields visit={visit.data} />
      <Checklist visit={visit.data} />
    </DetailScroll>
  );
};

export const VisitActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const visit = useVisit(contentId);
  const steps = useVisitSteps();
  const manage = useCan()(PERMISSIONS.visitManage);
  const works = useWorks(visit.data?.assignedTo);

  if (works && visit.data?.status === 'in_progress')
    return (
      <Button size="sm" disabled={steps.pending} onClick={() => steps.complete(contentId)}>
        <IconCircleCheck />
        {t('complete-visit', 'Complete')}
      </Button>
    );

  if (visit.data?.status !== 'planned') return null;

  return (
    <>
      {works && (
        <Button size="sm" disabled={steps.pending} onClick={() => steps.checkIn(contentId)}>
          <IconMapPin />
          {t('check-in', 'Check in')}
        </Button>
      )}
      {manage && (
        <Button
          size="sm"
          variant="secondary"
          disabled={steps.pending}
          onClick={() => steps.miss(contentId)}
        >
          <IconClockPause />
          {t('mark-missed', 'Missed')}
        </Button>
      )}
      {manage && (
        <Button
          size="icon"
          variant="ghost"
          aria-label={t('delete', 'Delete')}
          disabled={steps.pending}
          onClick={() => steps.remove(contentId)}
        >
          <IconTrash />
        </Button>
      )}
    </>
  );
};
