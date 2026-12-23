import { memberQueries } from '@erxes/core-contract/client';
import {
  IconArchive,
  IconCategory,
  IconDoorEnter,
  IconHash,
  IconMap2,
  IconMapPin,
  IconPlus,
  IconUser,
  IconUsersGroup,
} from '@tabler/icons-react';
import {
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
import { RecordTitle } from '~/components/RecordTitle.tsx';
import { PanelActions } from '~/components/PanelActions.tsx';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { paths } from '~/layout/paths.ts';
import { OldGates } from './OldGates.tsx';
import { OpenPlaceForm } from './OpenPlaceForm.tsx';
import { PlaceSettingsForm } from './PlaceSettingsForm.tsx';
import {
  GATE_TYPE,
  KIND_INFO,
  type Place,
  type PlaceWithGates,
  usePlace,
  usePlaceDetail,
} from './usePlaces.ts';
import { LoadError, NotLoaded } from '~/components/LoadError.tsx';

export const PlaceNew = ({ defaults, onCreated, onCancel }: TRecordDraftProps) => (
  <OpenPlaceForm
    kind={defaults['kind'] === 'store' ? 'store' : 'warehouse'}
    aimag={AIMAGS.find((aimag) => aimag === defaults['aimag'])}
    onSaved={(place) => onCreated(place.branchId)}
    onCancel={onCancel}
  />
);

export const PlaceTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const place = usePlace(contentId);

  if (place.isPending) return <Skeleton className="h-4 w-32" />;

  if (!place.data) return place.error ? <NotLoaded /> : <span className="truncate" />;

  const { key, label } = KIND_INFO[place.data.kind];

  return (
    <RecordTitle name={place.data.name}>
      <span className="text-muted-foreground">{t(key, label)}</span>
    </RecordTitle>
  );
};

/** A warehouse's gates: where each keeper picks. A product sits at one; the rest at none. */
const Gates = ({ place }: { place: PlaceWithGates }) => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const manages = useCan()(PERMISSIONS.placeManage);

  return (
    <PanelSection title={t('gates', 'Gates')}>
      {place.gates.length === 0 && (
        <p className="px-2 text-xs text-muted-foreground">
          {t('no-gates', 'No gates: one general list picks every product')}
        </p>
      )}
      {place.gates.map((gate) => (
        <PanelField
          key={gate.id}
          icon={gate.archivedAt ? IconArchive : IconDoorEnter}
          label={gate.name}
        >
          <RecordTableInlineCell>
            {manages && !gate.archivedAt ? (
              <RecordTableInlineCell.Anchor
                onClick={() => open({ contentType: GATE_TYPE, contentId: gate.id })}
              >
                {gate.keeperId ? (
                  <MemberInline memberId={gate.keeperId} members={memberQueries} />
                ) : (
                  t('no-keeper', 'No keeper yet')
                )}
              </RecordTableInlineCell.Anchor>
            ) : (
              <span className="text-xs text-muted-foreground">
                {gate.archivedAt
                  ? t('archived', 'Archived')
                  : gate.keeperId && (
                      <MemberInline memberId={gate.keeperId} members={memberQueries} />
                    )}
              </span>
            )}
          </RecordTableInlineCell>
        </PanelField>
      ))}
      {manages && (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => openNew(GATE_TYPE, { warehouseBranchId: place.branchId })}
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
      {place.code && (
        <PanelField icon={IconHash} label={t('code', 'Code')}>
          <span className="px-2 text-xs">{place.code}</span>
        </PanelField>
      )}
      {!manages && (
        <PanelField icon={IconUsersGroup} label={t('department', 'Department')}>
          <span className="px-2 text-xs">{place.departmentName ?? '—'}</span>
        </PanelField>
      )}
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
      {!manages && place.keeperId && (
        <PanelField icon={IconUser} label={t('general-keeper', 'Keeper of the general list')}>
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
  const detail = usePlaceDetail(contentId);
  const manages = useCan()(PERMISSIONS.placeManage);

  if (place.isPending) return <Spinner area="lg" />;

  if (!place.data) return place.error ? <LoadError error={place.error} className="p-3" /> : null;

  const warehouse = place.data.kind === 'warehouse';

  const head = (
    <>
      <Facts place={place.data} />
      {warehouse && detail.data && <Gates place={detail.data} />}
      {warehouse && manages && (detail.data?.oldGates ?? 0) > 0 && <OldGates place={place.data} />}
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

  return (
    <PanelActions
      actions={[
        place?.kind === 'warehouse' && {
          value: 'products',
          label: t('place-products', 'Place products'),
          icon: IconCategory,
          onSelect: () => void navigate(paths.placement(place.branchId)),
        },
      ]}
    />
  );
};
