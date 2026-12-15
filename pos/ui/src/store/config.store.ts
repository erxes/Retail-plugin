import { atom } from 'jotai';
import { atomWithQuery } from 'jotai-tanstack-query';
import { orpc } from '@/lib/orpc';
import { posIdAtom, sessionTokenAtom } from './session.store';

/** The POSes the hub sells for, asked every 10 s: a config the hub pulled shows as a new `pulledAt`. */
const configsQueryAtom = atomWithQuery(() => ({
  ...orpc.configs.list.queryOptions(),
  refetchInterval: 10_000,
}));

/** The hub's POSes, or null while they load or when the hub is out of reach. */
export const configsAtom = atom((get) => get(configsQueryAtom).data ?? null);

/** Whether the hub answered the POS list: loading, error or ready. */
export const configsStateAtom = atom((get) => {
  const query = get(configsQueryAtom);

  return query.isError ? 'error' : query.isPending ? 'loading' : 'ready';
});

/** The device's POS: the one picked, else the hub's first, as the old client chose. */
export const currentPosIdAtom = atom((get) => {
  const picked = get(posIdAtom);
  const poses = get(configsAtom) ?? [];

  return poses.some((pos) => pos.id === picked) ? picked : (poses[0]?.id ?? null);
});

/** When the hub last pulled the device's POS config; null until the hub says. */
export const pulledAtAtom = atom((get) => {
  const posId = get(currentPosIdAtom);

  return (
    get(configsAtom)
      ?.find((pos) => pos.id === posId)
      ?.pulledAt.getTime() ?? null
  );
});

const configQueryAtom = atomWithQuery((get) => {
  const input = { posId: get(currentPosIdAtom) ?? '' };

  return {
    ...orpc.configs.current.queryOptions({
      input,
      // Each pull on the hub is a config to read again: what erxes saved reaches the till.
      queryKey: [...orpc.configs.current.queryKey({ input }), get(pulledAtAtom)],
      // The POS's last config shows until the new one comes, so selling goes on meanwhile.
      placeholderData: (previous) => (previous?.pos.id === input.posId ? previous : undefined),
    }),
    enabled: Boolean(input.posId),
  };
});

/** The device's POS config, as the hub last pulled it. */
export const configAtom = atom((get) => get(configQueryAtom).data ?? null);

/** Whether the POS config or the cashier is still loading, before anything can show. */
export const configLoadingAtom = atom(
  (get) =>
    get(configsQueryAtom).isPending ||
    (get(configQueryAtom).isLoading && !get(configAtom)) ||
    get(currentUserQueryAtom).isLoading,
);

const currentUserQueryAtom = atomWithQuery((get) => ({
  ...orpc.auth.currentUser.queryOptions(),
  enabled: Boolean(get(sessionTokenAtom)),
  retry: false,
}));

/** The signed-in cashier, when their session is for the device's POS. */
export const currentUserAtom = atom((get) => {
  const user = get(currentUserQueryAtom).data;
  const config = get(configAtom);

  return user && config?.users.some((candidate) => candidate.id === user.id) ? user : null;
});

export const userLabelAtom = atom((get) => {
  const user = get(currentUserAtom);

  return user?.fullName || user?.email || '';
});

/** The percent of an order the cashier's role may take off by hand; 0 when it may not. */
export const directDiscountLimitAtom = atom((get) => {
  const config = get(configAtom);
  const staff = config?.pos.permissionConfig[get(currentUserAtom)?.isAdmin ? 'admins' : 'cashiers'];

  return staff?.directDiscount ? (staff.directDiscountLimit ?? 0) : 0;
});
