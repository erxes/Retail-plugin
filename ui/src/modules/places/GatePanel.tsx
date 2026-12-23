import {
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useOpenRecord,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { RecordTitle } from '~/components/RecordTitle.tsx';
import { LoadError, NotLoaded } from '~/components/LoadError.tsx';
import { GateForm } from './GateForm.tsx';
import { PLACE_TYPE, useGate } from './usePlaces.ts';

/** A new gate of the warehouse whose panel asked for it; it goes back there once added. */
export const GateNew = ({ defaults, onCancel }: TRecordDraftProps) => {
  const { open } = useOpenRecord();
  const warehouseBranchId = defaults['warehouseBranchId'];

  if (typeof warehouseBranchId !== 'string') return null;

  return (
    <GateForm
      warehouseBranchId={warehouseBranchId}
      onSaved={() => open({ contentType: PLACE_TYPE, contentId: warehouseBranchId })}
      onCancel={onCancel}
    />
  );
};

export const GateTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const { gate, isPending, error } = useGate(contentId);

  if (isPending) return <Skeleton className="h-4 w-32" />;

  if (!gate) return error ? <NotLoaded /> : <span className="truncate" />;

  return (
    <RecordTitle name={gate.name}>
      <span className="text-muted-foreground">{t('place-gate', 'Gate')}</span>
    </RecordTitle>
  );
};

export const GateDetail = ({ contentId }: TRecordSlotProps) => {
  const { open } = useOpenRecord();
  const { gate, warehouseBranchId, isPending, error } = useGate(contentId);

  if (isPending) return <Spinner area="lg" />;

  if (!gate || !warehouseBranchId)
    return error ? <LoadError error={error} className="p-3" /> : null;

  const back = () => open({ contentType: PLACE_TYPE, contentId: warehouseBranchId });

  return (
    <GateForm
      key={gate.updatedAt.toISOString()}
      warehouseBranchId={warehouseBranchId}
      gate={gate}
      onSaved={back}
      onCancel={back}
    />
  );
};
