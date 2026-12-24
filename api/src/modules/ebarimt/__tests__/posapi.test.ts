import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { putReceipt } from '../posapi.ts';

/** What a send comes to when the network fails it with these words, as the till's device says them. */
const failedWith = (words: string) => {
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('fetch failed', { cause: new Error(words) });
  });

  return putReceipt('http://posapi.test', {});
};

describe('a receipt PosAPI gave no answer to', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['Node', 'connect ECONNREFUSED 192.168.1.20:7080'],
    ['Android', 'Failed to connect to /192.168.1.20:7080'],
    ['Android, with no such machine', 'Unable to resolve host "posapi.local"'],
    ['iPadOS', 'Could not connect to the server.'],
    ['iPadOS, with no such machine', 'A server with the specified hostname could not be found.'],
    ['iPadOS, with no network', 'The Internet connection appears to be offline.'],
  ])('was never sent, says %s', async (_device, words) => {
    await expect(failedWith(words)).resolves.toMatchObject({ ok: false, why: 'unreached' });
  });

  it.each([
    ['Node', 'read ECONNRESET'],
    ['Android', 'timeout'],
    ['iPadOS', 'The request timed out.'],
    ['iPadOS, cut off', 'The network connection was lost.'],
  ])('may have been issued, for all %s says', async (_device, words) => {
    await expect(failedWith(words)).resolves.toMatchObject({ ok: false, why: 'unanswered' });
  });
});
