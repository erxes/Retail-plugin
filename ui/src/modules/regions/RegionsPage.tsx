import { IconMap2, IconPlayerPlay } from '@tabler/icons-react';
import { AppBreadcrumb, Button, PageContainer, PageHeader, ScrollArea, Spinner } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { RegionMap, shadeOf } from './RegionMap.tsx';
import { AimagSide, OverviewSide } from './RegionSide.tsx';
import { type Aimag, useAimagName, useRegionData } from './useRegions.ts';

const LEGEND = [
  { count: 0, label: '0' },
  { count: 1, label: '1' },
  { count: 2, label: '2' },
  { count: 3, label: '3–4' },
  { count: 5, label: '5+' },
];

const Legend = () => (
  <div className="flex items-center gap-2 rounded-md border bg-background/90 px-2 py-1 text-xs backdrop-blur">
    {LEGEND.map(({ count, label }) => (
      <span key={label} className="flex items-center gap-1">
        <svg viewBox="0 0 10 10" className="size-3" aria-hidden>
          <rect width="10" height="10" rx="2" className={shadeOf(count)} />
        </svg>
        <span className="tabular-nums text-muted-foreground">{label}</span>
      </span>
    ))}
  </div>
);

const HoveredAimag = ({ aimag, count }: { aimag: Aimag; count: number }) => {
  const { t } = useTranslation('retail');
  const nameOf = useAimagName();

  return (
    <div className="rounded-lg border bg-background/90 px-3 py-2 shadow-sm backdrop-blur">
      <div className="text-sm font-semibold">{nameOf(aimag)}</div>
      <div className="text-xs text-muted-foreground">
        {t('branch-count', { count, defaultValue: '{{count}} branches' })}
      </div>
    </div>
  );
};

export const RegionsPage = () => {
  const { t } = useTranslation('retail');
  const nameOf = useAimagName();
  const canManage = useCan()(PERMISSIONS.stockManage);
  const { branches, counts, loading, error } = useRegionData();
  const [selected, setSelected] = useState<Aimag | null>(null);
  const [hovered, setHovered] = useState<Aimag | null>(null);
  const [intro, setIntro] = useState(0);
  const side = { branches, counts, canManage, onSelect: setSelected };

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('branch-map', 'Branch map'), icon: IconMap2 }]} />
        </PageHeader.Start>
      </PageHeader>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative min-h-96 flex-1 overflow-hidden bg-linear-to-br from-primary/10 via-background to-muted">
          <RegionMap
            key={intro}
            counts={counts}
            selected={selected}
            onSelect={setSelected}
            onHover={setHovered}
            nameOf={nameOf}
          />
          <div className="pointer-events-none absolute left-3 top-3">
            {hovered && <HoveredAimag aimag={hovered} count={counts.get(hovered) ?? 0} />}
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="absolute right-3 top-3"
            onClick={() => setIntro((value) => value + 1)}
          >
            <IconPlayerPlay />
            {t('play-again', 'Play again')}
          </Button>
          <div className="absolute bottom-3 left-3">
            <Legend />
          </div>
          <span className="absolute bottom-3 right-3 text-xs text-muted-foreground">
            © OpenStreetMap contributors · Natural Earth
          </span>
        </div>
        <div className="flex min-h-0 flex-col border-t lg:w-80 lg:border-l lg:border-t-0">
          <ScrollArea>
            <div className="p-4">
              {loading && <Spinner />}
              {error && (
                <p role="alert" className="text-xs text-destructive">
                  {error.message}
                </p>
              )}
              {!loading &&
                (selected ? <AimagSide aimag={selected} {...side} /> : <OverviewSide {...side} />)}
            </div>
          </ScrollArea>
        </div>
      </div>
    </PageContainer>
  );
};
