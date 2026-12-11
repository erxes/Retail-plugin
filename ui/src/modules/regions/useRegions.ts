import { unitQueries } from '@erxes/core-contract/client';
import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast, useUnits } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';

export type Aimag = InferClientOutputs<Client>['regions']['list']['data'][number]['aimag'];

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

export interface MapBranch {
  id: string;
  name: string;
  aimag: Aimag | null;
}

export const useRegionData = () => {
  const branches = useUnits(unitQueries, 'branch');
  const regions = useQuery(orpc.regions.list.queryOptions({ input: {} }));
  const regionOf = new Map(regions.data?.data.map((row) => [row.branchId, row.aimag]));

  const rows: MapBranch[] = branches.units.map((unit) => ({
    id: unit.id,
    name: unit.name,
    aimag: regionOf.get(unit.id) ?? null,
  }));

  const counts = new Map<Aimag, number>();

  for (const { aimag } of rows) if (aimag) counts.set(aimag, (counts.get(aimag) ?? 0) + 1);

  return {
    branches: rows,
    counts,
    loading: branches.loading || regions.isPending,
    error: branches.error ?? regions.error,
  };
};

export const useSetRegion = () => {
  const queryClient = useQueryClient();

  return useMutation(
    orpc.regions.set.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: orpc.regions.key() }),
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );
};
