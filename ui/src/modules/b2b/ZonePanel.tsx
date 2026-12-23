import { IconBuildingStore } from '@tabler/icons-react';
import {
  PanelField,
  PanelSection,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { PanelActions, useRecordActions } from '~/components/PanelActions.tsx';
import { useCan } from '~/components/useCan.ts';
import { useZone } from './useB2b.tsx';
import { useB2bSteps } from './useB2bSteps.ts';
import { ZoneForm } from './ZoneForm.tsx';
import { LoadError, NotLoaded } from '~/components/LoadError.tsx';

export const ZoneNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <ZoneForm onSaved={(zone) => onCreated(zone.id)} onCancel={onCancel} />
);

export const ZoneTitle = ({ contentId }: TRecordSlotProps) => {
  const zone = useZone(contentId);

  if (zone.isPending) return <Skeleton className="h-4 w-32" />;

  if (!zone.data) return <NotLoaded />;

  return <span className="truncate">{`${zone.data.code} · ${zone.data.name}`}</span>;
};

export const ZoneDetail = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const zone = useZone(contentId);

  if (zone.isPending) return <Spinner area="lg" />;

  if (zone.isError) return <LoadError error={zone.error} className="p-3" />;

  const stores = (
    <PanelSection title={t('zone', 'Zone')}>
      <PanelField label={t('stores', 'Stores')} icon={IconBuildingStore}>
        <span className="px-2 text-xs tabular-nums">
          {t('stores-active-of', {
            active: zone.data.storesActive,
            total: zone.data.storesTotal,
            defaultValue: '{{active}} active of {{total}}',
          })}
        </span>
      </PanelField>
    </PanelSection>
  );

  return <ZoneForm key={zone.data.updatedAt.toISOString()} zone={zone.data} before={stores} />;
};

export const ZoneActions = ({ contentId }: TRecordSlotProps) => {
  const can = useCan();
  const zone = useZone(contentId).data;
  const steps = useB2bSteps();
  const { remove } = useRecordActions();

  return (
    <PanelActions
      actions={[
        zone?.storesTotal === 0 &&
          can(PERMISSIONS.b2bManage) &&
          remove(() => steps.removeZone(contentId), steps.pending),
      ]}
    />
  );
};
