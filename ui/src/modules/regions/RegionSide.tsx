import { IconArrowLeft, IconBuildingStore, IconMapPin, IconPlus, IconX } from '@tabler/icons-react';
import { Button, Combobox, Command, Popover } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { shadeOf } from './RegionMap.tsx';
import { AIMAGS, type Aimag, type MapBranch, useAimagName, useSetRegion } from './useRegions.ts';

interface SideProps {
  branches: MapBranch[];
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

const PlaceBranch = ({ aimag, branches }: { aimag: Aimag; branches: MapBranch[] }) => {
  const { t } = useTranslation('retail');
  const nameOf = useAimagName();
  const set = useSetRegion();
  const [open, setOpen] = useState(false);
  const others = branches.filter((branch) => branch.aimag !== aimag);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button variant="secondary" size="sm" disabled={others.length === 0 || set.isPending} />
        }
      >
        <IconPlus />
        {t('place-branch', 'Add a branch here')}
      </Popover.Trigger>
      <Combobox.Content>
        <Command>
          <Command.Input placeholder={t('search', 'Search')} />
          <Command.List>
            <Command.Empty>{t('nothing-found', 'Nothing found')}</Command.Empty>
            {others.map((branch) => (
              <Command.Item
                key={branch.id}
                value={`${branch.name} ${branch.id}`}
                onSelect={() => {
                  setOpen(false);
                  set.mutate({ branchId: branch.id, aimag });
                }}
              >
                <IconBuildingStore />
                <span className="flex-1 truncate">{branch.name}</span>
                {branch.aimag && (
                  <span className="text-xs text-muted-foreground">{nameOf(branch.aimag)}</span>
                )}
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </Combobox.Content>
    </Popover>
  );
};

const BranchLine = ({ branch, canManage }: { branch: MapBranch; canManage: boolean }) => {
  const { t } = useTranslation('retail');
  const set = useSetRegion();

  return (
    <li className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-accent">
      <IconBuildingStore className="size-4 text-muted-foreground" />
      <span className="flex-1 truncate">{branch.name}</span>
      {canManage && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('remove-from-map', 'Take off the map')}
          disabled={set.isPending}
          onClick={() => set.mutate({ branchId: branch.id, aimag: null })}
        >
          <IconX />
        </Button>
      )}
    </li>
  );
};

export const AimagSide = ({
  aimag,
  branches,
  counts,
  canManage,
  onSelect,
}: SideProps & { aimag: Aimag }) => {
  const { t } = useTranslation('retail');
  const nameOf = useAimagName();
  const here = branches.filter((branch) => branch.aimag === aimag);
  const placed = branches.filter((branch) => branch.aimag).length;
  const share = placed > 0 ? Math.round((here.length / placed) * 100) : 0;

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
        <Fact label={t('branch-total', 'Branches')} value={here.length} />
        <Fact label={t('share', 'Share')} value={`${share}%`} />
        <Fact label={t('rank', 'Rank')} value={rank ? `#${rank}` : '—'} />
      </div>
      <Section title={t('branches-here', 'Branches here')}>
        {here.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t('no-branches-here', 'No branch is placed in this aimag yet.')}
          </p>
        ) : (
          <ul className="flex flex-col">
            {here.map((branch) => (
              <BranchLine key={branch.id} branch={branch} canManage={canManage} />
            ))}
          </ul>
        )}
        {canManage && <PlaceBranch aimag={aimag} branches={branches} />}
      </Section>
    </div>
  );
};

export const OverviewSide = ({ branches, counts, onSelect }: SideProps) => {
  const { t } = useTranslation('retail');
  const nameOf = useAimagName();
  const placed = branches.filter((branch) => branch.aimag).length;

  const countOf = (aimag: Aimag) => counts.get(aimag) ?? 0;
  const covered = AIMAGS.filter((aimag) => countOf(aimag) > 0).length;
  const ranked = AIMAGS.toSorted((a, b) => countOf(b) - countOf(a));
  const unplaced = branches.filter((branch) => !branch.aimag);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <Fact label={t('branch-total', 'Branches')} value={branches.length} />
        <Fact label={t('aimags-covered', 'Aimags covered')} value={`${covered}/${AIMAGS.length}`} />
        <Fact label={t('on-the-map', 'On the map')} value={placed} />
        <Fact label={t('not-placed', 'Not placed')} value={unplaced.length} />
      </div>
      <Section title={t('by-aimag', 'By aimag')}>
        {covered === 0 && (
          <p className="text-xs text-muted-foreground">
            {t('map-empty-hint', 'Click an aimag on the map to place your branches in it.')}
          </p>
        )}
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
        <Section title={t('not-placed', 'Not placed')}>
          <ul className="flex flex-col">
            {unplaced.map((branch) => (
              <li key={branch.id} className="flex items-center gap-2 px-2 py-1.5 text-xs">
                <IconMapPin className="size-4 text-muted-foreground" />
                <span className="truncate">{branch.name}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
};
