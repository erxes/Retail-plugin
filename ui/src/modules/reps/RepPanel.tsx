import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import { IconBuildingWarehouse, IconTag, IconTarget, IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  BranchesInline,
  Button,
  CompaniesInline,
  MemberInline,
  PanelField,
  PanelSection,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  toast,
  useMoney,
  useOpenRecord,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { useAsk } from '~/components/useAsk.ts';
import { orpc } from '~/orpc.ts';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { RepForm } from './RepForm.tsx';
import { type Rep, REP_TYPE, useRep, useRepsRefresh } from './useReps.ts';
import { LoadError } from '~/components/LoadError.tsx';

export const RepNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <RepForm onSaved={(rep) => onCreated(rep.userId)} onCancel={onCancel} />
);

export const RepTitle = ({ contentId }: TRecordSlotProps) => {
  const rep = useRep(contentId);

  if (rep.isPending) return <Skeleton className="h-4 w-32" />;

  return <MemberInline memberId={contentId} members={memberQueries} />;
};

const RepFacts = ({ rep }: { rep: Rep }) => {
  const { t } = useTranslation('retail');
  const money = useMoney();

  return (
    <PanelSection title={t('rep', 'Sales rep')}>
      <PanelField icon={IconBuildingWarehouse} label={t('sells-from', 'Sells from')}>
        <span className="px-2 text-xs">
          <BranchesInline units={unitQueries} branchIds={[rep.branchId]} />
        </span>
      </PanelField>
      {rep.supplierIds.length > 0 && (
        <PanelField icon={IconTag} label={t('brands', 'Brands')}>
          <span className="px-2 text-xs">
            <CompaniesInline companyIds={rep.supplierIds} contacts={contactSearchQueries} />
          </span>
        </PanelField>
      )}
      <PanelField icon={IconTarget} label={t('monthly-target', 'Monthly target')}>
        <span className="px-2 text-xs tabular-nums">{money(rep.monthlyTarget, 'MNT')}</span>
      </PanelField>
    </PanelSection>
  );
};

export const RepDetail = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const rep = useRep(contentId);
  const manages = useCan()(PERMISSIONS.b2bManage);

  if (rep.isPending) return <Spinner area="lg" />;

  if (!rep.data)
    return rep.error ? (
      <LoadError error={rep.error} className="p-3" />
    ) : (
      <p role="alert" className="p-3 text-xs text-destructive">
        {t('no-rep', 'This member is no rep')}
      </p>
    );

  if (!manages)
    return (
      <DetailScroll>
        <RepFacts rep={rep.data} />
      </DetailScroll>
    );

  return <RepForm key={rep.data.updatedAt.toISOString()} rep={rep.data} />;
};

export const RepActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { ask } = useAsk();
  const { dismiss } = useOpenRecord();
  const refresh = useRepsRefresh();
  const manages = useCan()(PERMISSIONS.b2bManage);

  const remove = useMutation(
    orpc.reps.remove.mutationOptions({
      onSuccess: () => {
        dismiss({ contentType: REP_TYPE, contentId });
        refresh();
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  if (!manages) return null;

  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={t('remove-rep', 'Stop being a rep')}
      disabled={remove.isPending}
      onClick={() =>
        ask(
          {
            message: t('remove-rep-confirm', 'Stop this member being a rep? Their orders stay.'),
            act: t('remove-rep', 'Stop being a rep'),
            destructive: true,
          },
          () => remove.mutate({ userId: contentId }),
        )
      }
    >
      <IconTrash />
    </Button>
  );
};
