import { type GeoPath, type GeoProjection, geoGraticule10, geoPath } from 'd3-geo';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  AIMAG_AREAS,
  type AimagArea,
  COARSE_AREAS,
  countriesIn,
  fitOf,
  type MapFit,
  projectionAt,
} from './geo.ts';
import type { Aimag } from './useRegions.ts';

const INTRO_MS = 3200;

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

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    <circle r={count > 9 ? 19 : 17} className="animate-pulse fill-primary/25" />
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

type Areas = readonly AimagArea[];

const byShade = (areas: Areas, counts: Map<Aimag, number>) => {
  const groups = new Map<string, AimagArea[]>();

  for (const area of areas) {
    const shade = shadeOf(counts.get(area.id) ?? 0);

    groups.set(shade, [...(groups.get(shade) ?? []), area]);
  }

  return [...groups].map(([shade, features]) => ({ shade, areas: { features } }));
};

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

const shadePaths = (path: GeoPath, progress: number, counts: Map<Aimag, number>) => {
  const groups = new Map(
    byShade(progress < 0.5 ? COARSE_AREAS : AIMAG_AREAS.features, counts).map(
      ({ shade, areas }) => [shade, areas.features.map((area) => path(area) ?? '').join('')],
    ),
  );

  return SHADES.map((shade) => groups.get(shade) ?? '');
};

interface FlightProps {
  width: number;
  height: number;
  end: MapFit;
  counts: Map<Aimag, number>;
  onLanded: () => void;
}

const Flight = ({ width, height, end, counts, onLanded }: FlightProps) => {
  const svg = useRef<SVGGElement>(null);
  const started = useRef<number | null>(null);
  const countsNow = useEffectEvent(() => counts);
  const land = useEffectEvent(onLanded);

  useEffect(() => {
    let frame = 0;

    const draw = (now: number) => {
      started.current ??= now;

      const progress = Math.min(1, (now - started.current) / INTRO_MS);
      const projection = projectionAt(progress, width, height, end);
      const path = geoPath(projection);
      const shades = shadePaths(path, progress, countsNow());
      const outline = shades.join('');

      const ds = [
        path({ type: 'Sphere' }) ?? '',
        path(GRATICULE) ?? '',
        path(countriesIn(projection, width, height)) ?? '',
        outline,
        outline,
        ...shades,
      ];

      for (const [index, d] of ds.entries()) svg.current?.children[index]?.setAttribute('d', d);

      if (progress < 1) frame = requestAnimationFrame(draw);
      else land();
    };

    frame = requestAnimationFrame(draw);

    return () => cancelAnimationFrame(frame);
  }, [width, height, end]);

  return (
    <g ref={svg}>
      <path className="fill-primary/5 stroke-primary/20" />
      <path className="fill-none stroke-primary/10" />
      <path className="fill-muted stroke-background" />
      <path className="fill-none stroke-primary stroke-3" />
      <path className="fill-background" />
      {SHADES.map((shade) => (
        <path key={shade} className={`${shade} stroke-background stroke-1`} />
      ))}
    </g>
  );
};

export const RegionMap = ({ counts, selected, onSelect, onHover, nameOf }: RegionMapProps) => {
  const { ref, width, height } = useSize();
  const [landed, setLanded] = useState(reducedMotion);
  const land = useCallback(() => setLanded(true), []);

  const end = useMemo(
    () => (width > 0 && height > 0 ? fitOf(width, height) : null),
    [width, height],
  );

  if (!end) return <div ref={ref} className="absolute inset-0" />;

  const projection = projectionAt(1, width, height, end);
  const path = geoPath(projection);

  return (
    <div ref={ref} className="absolute inset-0">
      <svg width={width} height={height} className="block" aria-label="Map of Mongolia's aimags">
        {landed ? (
          <>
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
            <g className="transition-opacity duration-700 starting:opacity-0">
              <Labels projection={projection} path={path} counts={counts} nameOf={nameOf} />
            </g>
          </>
        ) : (
          <Flight width={width} height={height} end={end} counts={counts} onLanded={land} />
        )}
      </svg>
    </div>
  );
};
