import { RPCLink } from '@orpc/client/message-port';
import type { Tablet } from '@/device/tillApp';
import { startHub } from './startHub';

/** The till's way to a hub it runs itself, in a web worker; `headers` go with every call. */
export const workerLink = (platform: Tablet, headers: () => Record<string, string>) => {
  const hub = startHub(platform);

  return new RPCLink({
    port: hub.port,
    headers,
    interceptors: [(call) => hub.call(() => call.next())],
  });
};
