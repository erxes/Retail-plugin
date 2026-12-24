import {
  type Icon,
  IconArchive,
  IconCategory,
  IconDoorEnter,
  IconListDetails,
  IconPackages,
  IconPlus,
} from '@tabler/icons-react';
import {
  Button,
  PanelSection,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useOpenRecord,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PERMISSIONS } from '@retail/api/permissions';
import { AIMAGS } from '@/regions/useRegions.ts';
import { RecordTitle } from '~/components/RecordTitle.tsx';
import { PanelActions } from '~/components/PanelActions.tsx';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { paths } from '~/layout/paths.ts';
import { KeeperPick } from './KeeperPick.tsx';
import { OldGates } from './OldGates.tsx';
import { OpenPlaceForm } from './OpenPlaceForm.tsx';
import { PlaceFacts } from './PlaceFacts.tsx';
import { balancesOf } from './placeLinks.ts';
import { valuesOf } from './placeRows.tsx';
import { PlaceSettingsForm } from './PlaceSettingsForm.tsx';
import {
  GATE_TYPE,
  KIND_INFO,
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

  const { name, kind, code } = place.data;
  const { key, label } = KIND_INFO[kind];

  return (
    <RecordTitle name={name}>
      <span className="text-muted-foreground">
        {[t(key, label), code].filter(Boolean).join(' · ')}
      </span>
    </RecordTitle>
  );
};

const PickedLine = ({
  icon: LineIcon,
  children,
  keeper,
}: {
  icon: Icon;
  children: ReactNode;
  keeper: ReactNode;
}) => (
  <div className="flex min-h-8 items-center gap-2 px-1 text-xs">
    <LineIcon className="size-4 shrink-0 text-muted-foreground" />
    <span className="flex min-w-0 flex-1 font-medium">{children}</span>
    <span className="flex max-w-1/2 shrink-0">{keeper}</span>
  </div>
);

/** What a warehouse's keepers pick: a line per gate, and one for the goods at none. */
const Picking = ({ place }: { place: PlaceWithGates }) => {
  const { t } = useTranslation('retail');
  const { open, openNew } = useOpenRecord();
  const manages = useCan()(PERMISSIONS.placeManage);
  const { branchId, gates } = place;

  return (
    <PanelSection title={t('gates-and-keepers', 'Gates and their keepers')} nested>
      {gates.map(({ id, name, keeperId, archivedAt }) => (
        <PickedLine
          key={id}
          icon={archivedAt ? IconArchive : IconDoorEnter}
          keeper={
            archivedAt ? (
              <span className="px-3 text-muted-foreground">{t('archived', 'Archived')}</span>
            ) : (
              <KeeperPick branchId={branchId} gateId={id} keeperId={keeperId} />
            )
          }
        >
          <button
            type="button"
            className="truncate hover:underline"
            onClick={() => open({ contentType: GATE_TYPE, contentId: id })}
          >
            {name}
          </button>
        </PickedLine>
      ))}
      <PickedLine
        icon={IconListDetails}
        keeper={<KeeperPick branchId={branchId} gateId={null} keeperId={place.keeperId} />}
      >
        <span className="truncate">
          {gates.length > 0 ? t('general-list', 'General list') : t('all-goods', 'All the goods')}
        </span>
      </PickedLine>
      {manages && (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => openNew(GATE_TYPE, { warehouseBranchId: branchId })}
        >
          <IconPlus />
          {t('add-gate', 'Add a gate')}
        </Button>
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

  const picking = place.data.kind === 'warehouse' && detail.data && <Picking place={detail.data} />;

  if (!manages)
    return (
      <DetailScroll>
        <div className="p-3">
          {picking}
          <PlaceFacts place={place.data} />
        </div>
      </DetailScroll>
    );

  return (
    <PlaceSettingsForm
      // Not `updatedAt`: a keeper picked above the form would drop what is typed in it.
      key={JSON.stringify(valuesOf(place.data))}
      place={place.data}
      before={
        <>
          {picking}
          {(detail.data?.oldGates ?? 0) > 0 && <OldGates place={place.data} />}
        </>
      }
    />
  );
};

export const PlaceActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const navigate = useNavigate();
  const place = usePlace(contentId).data;

  if (!place) return null;

  const { branchId, kind } = place;

  return (
    <PanelActions
      actions={[
        kind === 'warehouse' && {
          value: 'products',
          label: t('place-products', 'Place products'),
          icon: IconCategory,
          onSelect: () => void navigate(paths.placement(branchId)),
        },
        {
          value: 'stock',
          label: t('see-stock', 'See stock'),
          icon: IconPackages,
          onSelect: () => void navigate(balancesOf(branchId)),
        },
      ]}
    />
  );
};
