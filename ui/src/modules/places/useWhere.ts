import { type Aimag, useAimagName } from '@/regions/useRegions.ts';

/** Where a place stands, in a line: «Хөвсгөл, Мөрөн сум». */
export const useWhere = () => {
  const nameOf = useAimagName();

  return ({ aimag, address }: { aimag: Aimag | null; address: string | null }) =>
    [aimag && nameOf(aimag), address].filter(Boolean).join(', ');
};
