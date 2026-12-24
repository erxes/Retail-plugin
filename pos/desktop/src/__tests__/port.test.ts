import { once } from 'node:events';
import { createServer, type Server } from 'node:net';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { comesFree, freePort } from '../port.ts';

const HERE = '127.0.0.1';

describe('the hub’s port', () => {
  let other: Server | undefined;

  /** Another program on a port of this computer, on every address of it. */
  const takePort = async () => {
    other = createServer().listen(0, '0.0.0.0');
    await once(other, 'listening');

    const address = other.address();

    if (address === null || typeof address === 'string') throw new Error('It has no port');

    return address.port;
  };

  afterEach(() => other?.close());

  it('is the next free one when another program has it', async () => {
    const taken = await takePort();

    expect(await comesFree(taken, HERE, Date.now())).toBe(false);
    expect(await freePort(taken, HERE)).toBeGreaterThan(taken);
  });

  it('stays once the program that had it lets go in time', async () => {
    const taken = await takePort();

    setTimeout(() => other?.close(), 300);

    expect(await comesFree(taken, HERE, Date.now() + 5000)).toBe(true);
    expect(await freePort(taken, HERE)).toBe(taken);
  });
});
