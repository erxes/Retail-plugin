import { type GeoProjection, geoCentroid, geoDistance, geoOrthographic } from 'd3-geo';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import world from 'world-atlas/countries-110m.json';
import { z } from 'zod';
import aimagAreas from './aimags.geo.json';
import { AIMAGS } from './useRegions.ts';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const WorldTopology = z.custom<Topology<{ countries: GeometryCollection }>>(
  (value) => isRecord(value) && value.type === 'Topology' && isRecord(value.objects),
);

const Area = z.custom<Polygon | MultiPolygon>(
  (value) => isRecord(value) && (value.type === 'Polygon' || value.type === 'MultiPolygon'),
);

const AimagAreas = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(
    z.object({
      type: z.literal('Feature'),
      id: z.enum(AIMAGS),
      properties: z.object({}),
      geometry: Area,
    }),
  ),
});

const topology = WorldTopology.parse(world);

const COUNTRIES: Feature[] = feature(topology, topology.objects.countries).features;

export const AIMAG_AREAS = AimagAreas.parse(aimagAreas);

export type AimagArea = (typeof AIMAG_AREAS.features)[number];

const AIMAG_COLLECTION: FeatureCollection = AIMAG_AREAS;

const FROM: [number, number] = [-15, -20];
const TO: [number, number] = [-103.5, -46.6];

const PAD = 28;

const CENTRED = COUNTRIES.map((country) => ({ country, centre: geoCentroid(country) }));

export const countriesIn = (projection: GeoProjection, width: number, height: number) => {
  const [lambda, phi] = projection.rotate();
  const seen = Math.asin(Math.min(1, Math.hypot(width, height) / 2 / projection.scale()));
  const radius = Math.min(Math.PI / 2, seen) + 0.6;

  return {
    type: 'FeatureCollection' as const,
    features: CENTRED.filter(({ centre }) => geoDistance(centre, [-lambda, -phi]) < radius).map(
      ({ country }) => country,
    ),
  };
};

type Ring = number[][];

const thin = (ring: Ring, step: number): Ring => {
  const kept = ring.filter((_, index) => index % step === 0);
  const first = ring[0];

  return kept.length >= 4 && first ? [...kept, first] : ring;
};

const thinArea = (area: Polygon | MultiPolygon): Polygon | MultiPolygon =>
  area.type === 'Polygon'
    ? { type: 'Polygon', coordinates: area.coordinates.map((ring) => thin(ring, 6)) }
    : {
        type: 'MultiPolygon',
        coordinates: area.coordinates.map((polygon) => polygon.map((ring) => thin(ring, 6))),
      };

export const COARSE_AREAS = AIMAG_AREAS.features.map((area) => ({
  ...area,
  geometry: thinArea(area.geometry),
}));

export interface MapFit {
  scale: number;
  translate: [number, number];
}

export const fitOf = (width: number, height: number): MapFit => {
  const end = geoOrthographic()
    .rotate(TO)
    .fitExtent(
      [
        [PAD, PAD],
        [width - PAD, height - PAD],
      ],
      AIMAG_COLLECTION,
    );

  return { scale: end.scale(), translate: end.translate() };
};

const lerp = (from: number, to: number, at: number) => from + (to - from) * at;

const easeInOut = (at: number) => (at < 0.5 ? 4 * at ** 3 : 1 - (-2 * at + 2) ** 3 / 2);

export const projectionAt = (
  progress: number,
  width: number,
  height: number,
  end: MapFit,
): GeoProjection => {
  const at = easeInOut(progress);
  const startScale = Math.min(width, height) * 0.42;
  const [endX, endY] = end.translate;

  return geoOrthographic()
    .rotate([lerp(FROM[0], TO[0], at), lerp(FROM[1], TO[1], at)])
    .scale(startScale * (end.scale / startScale) ** at)
    .translate([lerp(width / 2, endX, at), lerp(height / 2, endY, at)])
    .precision(progress < 1 ? 1.5 : 0.7);
};
