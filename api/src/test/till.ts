import { once } from 'node:events';
import { z } from 'zod';
import { DeviceConnected } from '#/modules/pos/client/contract.ts';
import { createApp } from '#/server.ts';
import type { Client } from './member.ts';

/** Retail's app on a port of its own: its address, and how to stop it. */
export const serveApp = async () => {
  const server = createApp().listen(0);

  await once(server, 'listening');

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  return {
    base: `http://127.0.0.1:${address.port}`,
    close: () => {
      server.close();
    },
  };
};

/** A device calling `/pos-client`: with its token once it has one, and POST when it sends a body. */
export const callRetail = async (
  base: string,
  path: string,
  { token, body, headers }: { token?: string; body?: unknown; headers?: Record<string, string> },
) => {
  const response = await fetch(`${base}/pos-client${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  return { status: response.status, body: z.unknown().parse(await response.json()) };
};

/** A device that sets itself up with a code: a shop's Windows till unless `device` says more. */
export const sendCode = (
  base: string,
  code: string,
  device: { deviceKey?: string; platform?: string; model?: string; version?: string } = {},
  headers: Record<string, string> = {},
) =>
  callRetail(base, '/connect', {
    headers,
    body: {
      code,
      deviceKey: 'device-1',
      platform: 'windows',
      model: 'KASS-1',
      version: '1.0.0',
      ...device,
    },
  });

/** A device a manager added to the POS and set up, calling retail with its token. */
export const connectTill = async (
  base: string,
  client: Client,
  posId: string,
  device: Parameters<typeof sendCode>[2] = {},
) => {
  const { code } = await client.tillCredentials.addDevice({ posId });
  const { token } = DeviceConnected.parse((await sendCode(base, code, device)).body);

  const call = (path: string, body?: unknown, headers?: Record<string, string>) =>
    callRetail(base, path, { token, body, headers });

  return {
    code,
    token,
    call,
    parse: async <T extends z.ZodType>(schema: T, path: string, body?: unknown) =>
      schema.parse((await call(path, body)).body),
  };
};
