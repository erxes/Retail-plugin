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

/** The globe turned to face Mongolia. */
const FACING_MONGOLIA: [number, number] = [-103.5, -46.6];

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

/** The globe facing Mongolia, its aimags filling the box. */
export const projectionOf = (width: number, height: number): GeoProjection =>
  geoOrthographic()
    .rotate(FACING_MONGOLIA)
    .fitExtent(
      [
        [PAD, PAD],
        [width - PAD, height - PAD],
      ],
      AIMAG_COLLECTION,
    )
    .precision(0.7);
