import { IconArrowLeft, IconMapPinOff, IconPlus } from '@tabler/icons-react';
import { Button, useOpenRecord } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { KIND_INFO, type Place, PLACE_TYPE } from '@/places/usePlaces.ts';
import { shadeOf } from './RegionMap.tsx';
import { AIMAGS, type Aimag, useAimagName } from './useRegions.ts';

interface SideProps {
  places: Place[];
  counts: Map<Aimag, number>;
  canManage: boolean;
  onSelect: (aimag: Aimag | null) => void;
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex flex-col gap-2">
    <h3 className="text-xs font-medium text-accent-foreground">{title}</h3>
    {children}
  </section>
);

const Fact = ({ label, value }: { label: string; value: string | number }) => (
  <div className="flex flex-col rounded-lg border bg-background p-3">
    <span className="text-xs text-muted-foreground">{label}</span>
    <span className="text-xl font-semibold tabular-nums">{value}</span>
  </div>
);

const Swatch = ({ count }: { count: number }) => (
  <svg viewBox="0 0 10 10" className="size-3 shrink-0" aria-hidden>
    <rect width="10" height="10" rx="2" className={shadeOf(count)} />
  </svg>
);

/** A warehouse or store: its kind, name and address; opening it shows its record. */
const PlaceLine = ({ place }: { place: Place }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const { icon: KindIcon, key, label } = KIND_INFO[place.kind];

  return (
    <li>
      <button
        type="button"
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-accent"
        onClick={() => open({ contentType: PLACE_TYPE, contentId: place.branchId })}
      >
        <KindIcon className="size-4 shrink-0 text-muted-foreground" aria-label={t(key, label)} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate">{place.name}</span>
          {place.address && <span className="truncate text-muted-foreground">{place.address}</span>}
        </span>
      </button>
    </li>
  );
};

const OpenHere = ({ aimag, kind }: { aimag?: Aimag; kind: 'warehouse' | 'store' }) => {
  const { t } = useTranslation('retail');
  const { openNew } = useOpenRecord();

  return (
    <Button
      variant={kind === 'warehouse' ? 'default' : 'secondary'}
      size="sm"
      onClick={() => openNew(PLACE_TYPE, aimag ? { kind, aimag } : { kind })}
    >
      <IconPlus />
      {kind === 'warehouse'
        ? t('open-warehouse', 'Open a warehouse')
        : t('open-store', 'Open a store')}
    </Button>
  );
};

export const AimagSide = ({
  aimag,
  places,
  counts,
  canManage,
  onSelect,
}: SideProps & { aimag: Aimag }) => {
  const { t } = useTranslation('retail');
  const nameOf = useAimagName();
  const here = places.filter((place) => place.aimag === aimag);
  const warehouses = here.filter((place) => place.kind === 'warehouse');

  const rank =
    here.length > 0
      ? AIMAGS.filter((other) => (counts.get(other) ?? 0) > here.length).length + 1
      : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('all-aimags', 'All aimags')}
          onClick={() => onSelect(null)}
        >
          <IconArrowLeft />
        </Button>
        <Swatch count={here.length} />
        <h2 className="flex-1 truncate text-base font-semibold">{nameOf(aimag)}</h2>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Fact label={t('warehouses', 'Warehouses')} value={warehouses.length} />
        <Fact label={t('stores', 'Stores')} value={here.length - warehouses.length} />
        <Fact label={t('rank', 'Rank')} value={rank ? `#${rank}` : '—'} />
      </div>
      <Section title={t('places-here', 'Warehouses and stores here')}>
        {here.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t('no-places-here', 'Nothing opened in this aimag yet.')}
          </p>
        ) : (
          <ul className="flex flex-col">
            {here.map((place) => (
              <PlaceLine key={place.branchId} place={place} />
            ))}
          </ul>
        )}
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <OpenHere aimag={aimag} kind="warehouse" />
            <OpenHere aimag={aimag} kind="store" />
          </div>
        )}
      </Section>
    </div>
  );
};

export const OverviewSide = ({ places, counts, canManage, onSelect }: SideProps) => {
  const { t } = useTranslation('retail');
  const nameOf = useAimagName();
  const countOf = (aimag: Aimag) => counts.get(aimag) ?? 0;
  const covered = AIMAGS.filter((aimag) => countOf(aimag) > 0).length;
  const ranked = AIMAGS.toSorted((a, b) => countOf(b) - countOf(a));
  const unplaced = places.filter((place) => !place.aimag);
  const warehouses = places.filter((place) => place.kind === 'warehouse').length;

  if (places.length === 0)
    return (
      <div className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">{t('start-here', 'Start with a warehouse')}</h2>
        <p className="text-xs text-muted-foreground">
          {t(
            'start-here-hint',
            'Open a warehouse where it stands: its aimag, address and gates. Its stock, sales and deliveries are its own.',
          )}
        </p>
        {canManage && <OpenHere kind="warehouse" />}
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <Fact label={t('warehouses', 'Warehouses')} value={warehouses} />
        <Fact label={t('stores', 'Stores')} value={places.length - warehouses} />
        <Fact label={t('aimags-covered', 'Aimags covered')} value={`${covered}/${AIMAGS.length}`} />
        <Fact label={t('no-location', 'No location')} value={unplaced.length} />
      </div>
      {canManage && <OpenHere kind="warehouse" />}
      <Section title={t('by-aimag', 'By aimag')}>
        <ul className="flex flex-col">
          {ranked.map((aimag) => (
            <li key={aimag}>
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-accent"
                onClick={() => onSelect(aimag)}
              >
                <Swatch count={countOf(aimag)} />
                <span className="flex-1 truncate">{nameOf(aimag)}</span>
                <span
                  className={`tabular-nums ${countOf(aimag) > 0 ? 'font-semibold' : 'text-muted-foreground'}`}
                >
                  {countOf(aimag)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Section>
      {unplaced.length > 0 && (
        <Section title={t('no-location', 'No location')}>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <IconMapPinOff className="size-4" />
            {t('no-location-hint', 'Open one to set its aimag.')}
          </p>
          <ul className="flex flex-col">
            {unplaced.map((place) => (
              <PlaceLine key={place.branchId} place={place} />
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
};
