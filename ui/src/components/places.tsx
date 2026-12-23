import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { IconBuildingStore, IconBuildingWarehouse } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Select, stored } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { orpc } from '~/orpc.ts';

// The place a member works at now, picked at the top of the sidebar, and the pickers that offer
// retail's places by what they are for: never a branch of the org chart, never a gate.

export const ALL = 'all';

type PlaceRow = InferClientOutputs<Client>['places']['list']['items'][number];

/** What a place is for: a warehouse or a store; a gate is no place. */
export type PlaceKind = Exclude<PlaceRow['kind'], 'gate'>;

/** The place picked at the top of the sidebar, kept in this browser: `all` is every place. */
const workingPlaceState = stored({
  key: 'retail.workingPlace',
  schema: z.string(),
  initial: ALL,
});

const useWorkingPlaceState = () => useAtom(workingPlaceState);

/** The place a page works at now: a branch id, or undefined for all the member's places. */
export const useWorkingPlace = () => {
  const [picked] = useWorkingPlaceState();
  const mine = useMyPlaces().data ?? [];

  if (mine.length === 1) return mine[0]?.branchId;

  return picked === ALL || !mine.some((place) => place.branchId === picked) ? undefined : picked;
};

/** Retail's places of some kinds: every one, or the ones the member works at. */
const usePlaceRows = ({ mine }: { mine: boolean }) =>
  useQuery(orpc.places.list.queryOptions({ input: mine ? { mine: true } : {}, staleTime: 60_000 }));

const useMyPlaces = () => {
  const query = usePlaceRows({ mine: true });

  return { ...query, data: query.data?.items };
};

/**
 * Where a board of one place opens: `preferred` while the member still works there, else their
 * first warehouse, else their first store; no `branchId` while their places load (`pending`), or
 * when they work at none.
 */
export const useFirstPlace = (preferred?: string) => {
  const query = useMyPlaces();
  const mine = (query.data ?? []).filter((place) => place.kind !== 'gate');

  return {
    branchId: (
      mine.find((place) => place.branchId === preferred) ??
      mine.find((place) => place.kind === 'warehouse') ??
      mine[0]
    )?.branchId,
    pending: query.isPending,
  };
};

const KIND_ICONS = {
  warehouse: IconBuildingWarehouse,
  store: IconBuildingStore,
  gate: IconBuildingWarehouse,
};

const PlaceOption = ({ place }: { place: PlaceRow }) => {
  const Icon = KIND_ICONS[place.kind];

  return (
    <span className="flex min-w-0 items-center gap-2">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate">{place.name}</span>
    </span>
  );
};

/**
 * A warehouse or store, by what the field is for: `kinds` keeps to some kinds, `mine` to the
 * places the member works at, `allLabel` adds a choice of none (every place).
 */
export const PlaceSelect = ({
  id,
  value,
  onValueChange,
  kinds = ['warehouse', 'store'],
  mine = true,
  exclude,
  allLabel,
  placeholder,
}: {
  id?: string;
  value: string;
  onValueChange: (branchId: string) => void;
  kinds?: PlaceKind[];
  mine?: boolean;
  exclude?: string;
  allLabel?: string;
  placeholder?: string;
}) => {
  const { t } = useTranslation('retail');
  const rows = usePlaceRows({ mine }).data?.items ?? [];

  const places = rows.filter(
    (place) => place.kind !== 'gate' && kinds.includes(place.kind) && place.branchId !== exclude,
  );

  const picked = places.find((place) => place.branchId === value);
  const asking = placeholder ?? t('pick-place', 'Pick a place');

  return (
    <Select
      value={value || ALL}
      onValueChange={(next) => onValueChange(typeof next === 'string' && next !== ALL ? next : '')}
    >
      <Select.Trigger id={id} aria-label={asking}>
        <Select.Value>
          {picked ? (
            <PlaceOption place={picked} />
          ) : (
            (allLabel ?? <span className="text-muted-foreground">{asking}</span>)
          )}
        </Select.Value>
      </Select.Trigger>
      <Select.Content>
        {allLabel !== undefined && <Select.Item value={ALL}>{allLabel}</Select.Item>}
        {places.map((place) => (
          <Select.Item key={place.branchId} value={place.branchId}>
            <PlaceOption place={place} />
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

/**
 * The place the member works at, at the top of the sidebar: lists, boards and new documents
 * follow it. One who works at one place has it picked; «All» shows every place they work at.
 */
export const PlaceSwitcher = () => {
  const { t } = useTranslation('retail');
  const [picked, setPicked] = useWorkingPlaceState();
  const mine = useMyPlaces().data ?? [];
  const only = mine.length === 1 ? mine[0] : undefined;

  if (mine.length === 0) return null;

  if (only)
    return (
      <div className="flex h-8 items-center px-2 text-sm font-medium">
        <PlaceOption place={only} />
      </div>
    );

  return (
    <PlaceSelect
      value={picked === ALL ? '' : picked}
      onValueChange={(next) => setPicked(next || ALL)}
      allLabel={t('all-my-places', 'All my places')}
      placeholder={t('working-place', 'Where I work now')}
    />
  );
};
