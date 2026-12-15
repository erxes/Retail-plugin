import { useTranslation } from 'react-i18next';
import { type Place, usePlaces } from '@/places/usePlaces.ts';

export type Aimag = NonNullable<Place['aimag']>;

const AIMAG_NAMES: Record<Aimag, string> = {
  arkhangai: 'Arkhangai',
  'bayan-olgii': 'Bayan-Ölgii',
  bayankhongor: 'Bayankhongor',
  bulgan: 'Bulgan',
  'darkhan-uul': 'Darkhan-Uul',
  dornod: 'Dornod',
  dornogovi: 'Dornogovi',
  dundgovi: 'Dundgovi',
  'govi-altai': 'Govi-Altai',
  govisumber: 'Govisümber',
  khentii: 'Khentii',
  khovd: 'Khovd',
  khovsgol: 'Khövsgöl',
  omnogovi: 'Ömnögovi',
  orkhon: 'Orkhon',
  ovorkhangai: 'Övörkhangai',
  selenge: 'Selenge',
  sukhbaatar: 'Sükhbaatar',
  tov: 'Töv',
  ulaanbaatar: 'Ulaanbaatar',
  uvs: 'Uvs',
  zavkhan: 'Zavkhan',
};

export const AIMAGS = [
  'arkhangai',
  'bayan-olgii',
  'bayankhongor',
  'bulgan',
  'darkhan-uul',
  'dornod',
  'dornogovi',
  'dundgovi',
  'govi-altai',
  'govisumber',
  'khentii',
  'khovd',
  'khovsgol',
  'omnogovi',
  'orkhon',
  'ovorkhangai',
  'selenge',
  'sukhbaatar',
  'tov',
  'ulaanbaatar',
  'uvs',
  'zavkhan',
] as const satisfies readonly Aimag[];

export const useAimagName = () => {
  const { t } = useTranslation('retail');

  return (aimag: Aimag) => t(`aimag-${aimag}`, AIMAG_NAMES[aimag]);
};

/** Warehouses and stores on the map, gates being inside their warehouse; counted per aimag. */
export const useRegionData = () => {
  const { data, isPending, error } = usePlaces();
  const places = (data?.items ?? []).filter((place) => place.kind !== 'gate');
  const counts = new Map<Aimag, number>();

  for (const { aimag } of places) if (aimag) counts.set(aimag, (counts.get(aimag) ?? 0) + 1);

  return { places, counts, loading: isPending, error };
};
