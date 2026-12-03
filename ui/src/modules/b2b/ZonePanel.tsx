import { IconBuildingStore, IconTrash } from '@tabler/icons-react';
import {
  Button,
  PanelField,
  PanelSection,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { useZone } from './useB2b.tsx';
import { useB2bSteps } from './useB2bSteps.ts';
import { ZoneForm } from './ZoneForm.tsx';

export const ZoneNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <ZoneForm onSaved={(zone) => onCreated(zone.id)} onCancel={onCancel} />
);

export const ZoneTitle = ({ contentId }: TRecordSlotProps) => {
  const zone = useZone(contentId);

  if (zone.isPending) return <Skeleton className="h-4 w-32" />;

  return (
    <span className="truncate">
      {zone.data ? `${zone.data.code} · ${zone.data.name}` : zone.error?.message}
    </span>
  );
};

export const ZoneDetail = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const zone = useZone(contentId);

  if (zone.isPending) return <Spinner area="lg" />;

  if (zone.isError)
    return (
      <p role="alert" className="p-3 text-xs text-destructive">
        {zone.error.message}
      </p>
    );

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
  const { t } = useTranslation('retail');
  const can = useCan();
  const zone = useZone(contentId);
  const steps = useB2bSteps();

  if (!zone.data || zone.data.storesTotal > 0 || !can(PERMISSIONS.b2bManage)) return null;

  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={t('delete', 'Delete')}
      disabled={steps.pending}
      onClick={() => steps.removeZone(contentId)}
    >
      <IconTrash />
    </Button>
  );
};
