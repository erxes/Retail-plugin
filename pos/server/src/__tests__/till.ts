import { createRouterClient } from '@orpc/server';
import { connectedPoses, pullChanged } from '#/configs/stored.ts';
import { router } from '#/router.ts';
import { pushOutbox } from '#/sync/push.ts';
import { answer, CODE, RETAIL_URL } from './retailApi.ts';
import { config, PASSWORD } from './retailConfig.ts';

/** The hub as the device's own till calls it, signed in with `token` or not. */
export const hub = (token?: string) =>
  createRouterClient(router, {
    context: { authorization: token ? `Bearer ${token}` : undefined, onDevice: true },
  });

/**
 * Connects the hub to the stand-in's POS with the code the web showed, or pulls the config again of
 * the one it has; given a POS, it is the one the code is for.
 */
export const connect = async (posId?: string) => {
  const [pos] = await hub().configs.list();

  if (pos && !posId) await hub().configs.sync({ posId: pos.id });
  else await hub().configs.connect({ url: RETAIL_URL, code: CODE });
};

export const signIn = async (email = 'cashier@shop.test', posId = 'pos-1') => {
  const { token } = await hub().auth.login({ posId, email, password: PASSWORD });

  return hub(token);
};

/**
 * The hub set up with a POS whose settings `pos` changes, the rest of its config `rest`, and a
 * cashier signed in.
 */
export const till = async (
  pos: Record<string, unknown> = {},
  rest: Record<string, unknown> = {},
) => {
  const base = config();

  answer.body = { ...base, ...rest, pos: { ...base.pos, ...pos } };
  await connect();

  return signIn();
};

/** A round of the hub's push, and one of its check for a config that changed. */
export const pushAll = async () => {
  await Promise.all((await connectedPoses()).map(pushOutbox));
};

export const checkAll = async () => {
  await Promise.all((await connectedPoses()).map(pullChanged));
};
