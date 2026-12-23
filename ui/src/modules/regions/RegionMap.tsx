import { type GeoPath, type GeoProjection, geoGraticule10, geoPath } from 'd3-geo';
import { useCallback, useMemo, useState } from 'react';
import { AIMAG_AREAS, type AimagArea, countriesIn, projectionOf } from './geo.ts';
import type { Aimag } from './useRegions.ts';

const NAMED_AREA = 2400;

const BADGE_AT: Partial<Record<Aimag, [number, number]>> = {
  tov: [105.3, 46.9],
  selenge: [107.4, 49.9],
  bulgan: [102.6, 49.3],
};

const GRATICULE = geoGraticule10();

const SHADES = [
  'fill-primary/10',
  'fill-primary/30',
  'fill-primary/50',
  'fill-primary/70',
  'fill-primary/90',
] as const;

export const shadeOf = (count: number) => {
  if (count <= 0) return SHADES[0];

  if (count === 1) return SHADES[1];

  if (count === 2) return SHADES[2];

  return count <= 4 ? SHADES[3] : SHADES[4];
};

const useSize = () => {
  const [size, setSize] = useState({ width: 0, height: 0 });

  const ref = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;

    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });

    observer.observe(node);

    return () => observer.disconnect();
  }, []);

  return { ref, ...size };
};

interface AimagProps {
  area: AimagArea;
  d: string;
  count: number;
  selected: boolean;
  onSelect: (aimag: Aimag) => void;
  onHover: (aimag: Aimag | null) => void;
  label: string;
}

const AimagPath = ({ area, d, count, selected, onSelect, onHover, label }: AimagProps) => (
  <path
    d={d}
    aria-label={label}
    className={`${shadeOf(count)} cursor-pointer outline-none transition-opacity duration-200 hover:opacity-75 ${
      selected ? 'stroke-primary stroke-2' : 'stroke-background stroke-1'
    }`}
    onClick={() => onSelect(area.id)}
    onMouseEnter={() => onHover(area.id)}
    onMouseLeave={() => onHover(null)}
  />
);

const CountBadge = ({ count }: { count: number }) => (
  <g>
    <circle r={count > 9 ? 19 : 17} className="fill-primary/25" />
    <circle r={count > 9 ? 13 : 11} className="fill-primary stroke-background stroke-2" />
    <text
      textAnchor="middle"
      dominantBaseline="central"
      className="fill-primary-foreground text-xs font-semibold tabular-nums"
    >
      {count}
    </text>
  </g>
);

const Labels = ({
  projection,
  path,
  counts,
  nameOf,
}: {
  projection: GeoProjection;
  path: GeoPath;
  counts: Map<Aimag, number>;
  nameOf: (aimag: Aimag) => string;
}) =>
  AIMAG_AREAS.features.map((area) => {
    const count = counts.get(area.id) ?? 0;
    const at = BADGE_AT[area.id];
    const [x, y] = (at && projection(at)) ?? path.centroid(area);
    const named = path.area(area) > NAMED_AREA;

    return (
      <g key={area.id} transform={`translate(${x} ${y})`} className="pointer-events-none">
        {count > 0 && <CountBadge count={count} />}
        {named && (
          <text
            y={count > 0 ? 26 : 0}
            textAnchor="middle"
            dominantBaseline="central"
            paintOrder="stroke"
            className="fill-foreground/70 stroke-background stroke-2 text-xs font-medium"
          >
            {nameOf(area.id)}
          </text>
        )}
      </g>
    );
  });

export interface RegionMapProps {
  counts: Map<Aimag, number>;
  selected: Aimag | null;
  onSelect: (aimag: Aimag) => void;
  onHover: (aimag: Aimag | null) => void;
  nameOf: (aimag: Aimag) => string;
}

const AREA_COLLECTION = { type: 'FeatureCollection' as const, features: AIMAG_AREAS.features };

const Outline = ({ d }: { d: string }) => (
  <>
    <path d={d} className="fill-none stroke-primary stroke-3" />
    <path d={d} className="fill-background" />
  </>
);

const inFront = (selected: Aimag | null) =>
  selected
    ? [
        ...AIMAG_AREAS.features.filter((area) => area.id !== selected),
        ...AIMAG_AREAS.features.filter((area) => area.id === selected),
      ]
    : AIMAG_AREAS.features;

/**
 * Mongolia's aimags, shaded by how many warehouses and stores each has. The map opens on Mongolia
 * at once: a member comes here for the counts, so nothing plays before them.
 */
export const RegionMap = ({ counts, selected, onSelect, onHover, nameOf }: RegionMapProps) => {
  const { ref, width, height } = useSize();

  const projection = useMemo(
    () => (width > 0 && height > 0 ? projectionOf(width, height) : null),
    [width, height],
  );

  if (!projection) return <div ref={ref} className="absolute inset-0" />;

  const path = geoPath(projection);

  return (
    <div ref={ref} className="absolute inset-0">
      <svg width={width} height={height} className="block" aria-label="Map of Mongolia's aimags">
        <path d={path({ type: 'Sphere' }) ?? ''} className="fill-primary/5 stroke-primary/20" />
        <path d={path(GRATICULE) ?? ''} className="fill-none stroke-primary/10" />
        <path
          d={path(countriesIn(projection, width, height)) ?? ''}
          className="fill-muted stroke-background"
        />
        <g className="drop-shadow-md">
          <Outline d={path(AREA_COLLECTION) ?? ''} />
          {inFront(selected).map((area) => (
            <AimagPath
              key={area.id}
              area={area}
              d={path(area) ?? ''}
              count={counts.get(area.id) ?? 0}
              selected={selected === area.id}
              onSelect={onSelect}
              onHover={onHover}
              label={nameOf(area.id)}
            />
          ))}
        </g>
        <g>
          <Labels projection={projection} path={path} counts={counts} nameOf={nameOf} />
        </g>
      </svg>
    </div>
  );
};
