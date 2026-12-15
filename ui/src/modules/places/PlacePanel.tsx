import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import {
  IconBuildingWarehouse,
  IconCategory,
  IconDoorEnter,
  IconHash,
  IconMap2,
  IconMapPin,
  IconPlus,
  IconUser,
} from '@tabler/icons-react';
import {
  BranchesInline,
  Button,
  MemberInline,
  PanelField,
  PanelSection,
  RecordTableInlineCell,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useOpenRecord,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PERMISSIONS } from '@retail/api/permissions';
import { AIMAGS, useAimagName } from '@/regions/useRegions.ts';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { paths } from '~/layout/paths.ts';
import { GateForm } from './GateForm.tsx';
import { OpenPlaceForm } from './OpenPlaceForm.tsx';
import { PlaceSettingsForm } from './PlaceSettingsForm.tsx';
import { gatesOf, KIND_INFO, type Place, PLACE_TYPE, usePlace, usePlaces } from './usePlaces.ts';

export const PlaceNew = ({ defaults, onCreated, onCancel }: TRecordDraftProps) => {
  const warehouseBranchId = defaults['warehouseBranchId'];

  if (defaults['kind'] === 'gate' && typeof warehouseBranchId === 'string')
    return (
      <GateForm
        warehouseBranchId={warehouseBranchId}
        onSaved={(gate) => onCreated(gate.branchId)}
        onCancel={onCancel}
      />
    );

  return (
    <OpenPlaceForm
      kind={defaults['kind'] === 'store' ? 'store' : 'warehouse'}
      aimag={AIMAGS.find((aimag) => aimag === defaults['aimag'])}
      onSaved={(place) => onCreated(place.branchId)}
      onCancel={onCancel}
    />
  );
};

export const PlaceTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const place = usePlace(contentId);

  if (place.isPending) return <Skeleton className="h-4 w-32" />;

  if (!place.data) return <span className="truncate">{place.error?.message}</span>;

  const { key, label } = KIND_INFO[place.data.kind];

  return (
    <span className="flex min-w-0 items-center gap-2 truncate">
      <span className="truncate">{place.data.name}</span>
      <span className="text-muted-foreground">{t(key, label)}</span>
    </span>
  );
};

const Gates = ({ place }: { place: Place }) => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const gates = gatesOf(usePlaces().data?.items ?? [], place.branchId);
  const manages = useCan()(PERMISSIONS.placeManage);

  return (
    <PanelSection title={t('gates', 'Gates')}>
      {gates.map((gate) => (
        <PanelField key={gate.branchId} icon={IconDoorEnter} label={gate.name}>
          <RecordTableInlineCell>
            <RecordTableInlineCell.Anchor
              onClick={() => open({ contentType: PLACE_TYPE, contentId: gate.branchId })}
            >
              {gate.keeperId ? (
                <MemberInline memberId={gate.keeperId} members={memberQueries} />
              ) : (
                t('no-keeper', 'No keeper yet')
              )}
            </RecordTableInlineCell.Anchor>
          </RecordTableInlineCell>
        </PanelField>
      ))}
      {manages && (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => openNew(PLACE_TYPE, { kind: 'gate', warehouseBranchId: place.branchId })}
        >
          <IconPlus />
          {t('add-gate', 'Add a gate')}
        </Button>
      )}
    </PanelSection>
  );
};

const Facts = ({ place }: { place: Place }) => {
  const { t } = useTranslation('retail');
  const nameOf = useAimagName();
  const manages = useCan()(PERMISSIONS.placeManage);
  const { key, label, icon } = KIND_INFO[place.kind];

  return (
    <PanelSection title={t('place', 'Place')}>
      <PanelField icon={icon} label={t('kind', 'Kind')}>
        <span className="px-2 text-xs">{t(key, label)}</span>
      </PanelField>
      {!manages && place.aimag && (
        <PanelField icon={IconMap2} label={t('aimag', 'Aimag')}>
          <span className="px-2 text-xs">{nameOf(place.aimag)}</span>
        </PanelField>
      )}
      {!manages && place.address && (
        <PanelField icon={IconMapPin} label={t('address', 'Address')}>
          <span className="px-2 text-xs">{place.address}</span>
        </PanelField>
      )}
      {place.code && (
        <PanelField icon={IconHash} label={t('code', 'Code')}>
          <span className="px-2 text-xs">{place.code}</span>
        </PanelField>
      )}
      {place.parentBranchId && (
        <PanelField icon={IconBuildingWarehouse} label={t('warehouse', 'Warehouse')}>
          <span className="px-2 text-xs">
            <BranchesInline units={unitQueries} branchIds={[place.parentBranchId]} />
          </span>
        </PanelField>
      )}
      {!manages && place.keeperId && (
        <PanelField icon={IconUser} label={t('keeper', 'Keeper')}>
          <span className="px-2 text-xs">
            <MemberInline memberId={place.keeperId} members={memberQueries} />
          </span>
        </PanelField>
      )}
    </PanelSection>
  );
};

export const PlaceDetail = ({ contentId }: TRecordSlotProps) => {
  const place = usePlace(contentId);
  const manages = useCan()(PERMISSIONS.placeManage);

  if (place.isPending) return <Spinner area="lg" />;

  if (!place.data)
    return (
      <p role="alert" className="p-3 text-xs text-destructive">
        {place.error?.message}
      </p>
    );

  const head = (
    <>
      <Facts place={place.data} />
      {place.data.kind === 'warehouse' && <Gates place={place.data} />}
    </>
  );

  if (!manages) return <DetailScroll>{head}</DetailScroll>;

  return (
    <PlaceSettingsForm key={place.data.updatedAt.toISOString()} place={place.data} before={head} />
  );
};

export const PlaceActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const navigate = useNavigate();
  const place = usePlace(contentId).data;

  if (place?.kind !== 'warehouse') return null;

  return (
    <Button
      size="sm"
      variant="secondary"
      onClick={() => void navigate(paths.placement(place.branchId))}
    >
      <IconCategory />
      {t('place-products', 'Place products')}
    </Button>
  );
};
