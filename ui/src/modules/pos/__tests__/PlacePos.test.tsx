import { StandardRPCJsonSerializer } from '@orpc/client/standard';
import { HostSessionProvider, setPluginRuntime } from 'erxes-ui';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { PERMISSIONS } from '@retail/api/permissions';
import { PlacePos } from '@/pos/PlacePos.tsx';
import { click, render } from '~/test/render.ts';

const serializer = new StandardRPCJsonSerializer();

const WHEN = new Date('2026-12-15T10:00:00Z');

const PLACE = {
  id: 'place-1',
  branchId: 'branch-1',
  kind: 'warehouse',
  name: 'Мөрөн агуулах',
  code: null,
  parentBranchId: null,
  keeperId: null,
  position: 0,
  portalEnabled: false,
  sourceBranchId: null,
  aimag: 'khovsgol',
  address: null,
  createdBy: 'owner',
  createdAt: WHEN,
  updatedAt: WHEN,
};

const POS = {
  id: 'pos-1',
  name: 'Мөрөн агуулах',
  branchId: 'branch-1',
  adminIds: ['owner'],
  cashierIds: ['cashier'],
  paymentTypes: [{ type: 'card', title: 'Карт' }],
  gatewayIds: [],
  allowTypes: ['take'],
  beginNumber: null,
  maxSkipNumber: null,
  banFractions: false,
  showRemainder: true,
  checkRemainder: false,
  issueEbarimt: false,
  ebarimtId: null,
  orderPassword: null,
  cashierDiscountLimit: 5,
  adminDiscountLimit: 10,
  cashierSeesReport: false,
  lastSyncedAt: null,
  createdBy: 'owner',
  createdAt: WHEN,
  updatedAt: WHEN,
  hasToken: false,
};

const Call = z.object({ json: z.record(z.string(), z.unknown()) });

/** What the stand-in API holds and what the page sent it, by procedure. */
let poses: (typeof POS)[] = [];
let sent: { path: string; input: Record<string, unknown> }[] = [];

const answerOf = (path: string, input: Record<string, unknown>) => {
  switch (path) {
    case 'places/list':
      return { items: [PLACE] };
    case 'pos/list':
      return { items: poses };
    case 'pos/options':
      return { gateways: [], ebarimtConfigs: [] };
    case 'pos/passwords':
      return { items: [] };
    case 'pos/create':
      poses = [{ ...POS, cashierIds: [], adminIds: [], paymentTypes: [] }];

      return poses[0];
    case 'pos/update':
      poses = poses.map((pos) => ({ ...pos, ...input, updatedAt: new Date() }));

      return poses[0];
    case 'tillCredentials/issueHubToken':
      poses = poses.map((pos) => ({ ...pos, hasToken: true }));

      return { token: 'pos_shown-once' };
    default:
      throw new Error(`No stand-in for ${path}`);
  }
};

beforeEach(() => {
  poses = [];
  sent = [];
  setPluginRuntime({
    session: async () => ({
      token: 't',
      expiresAt: '2999-01-01T00:00:00Z',
      apiUrl: 'http://api.test',
    }),
    subscribe: () => () => undefined,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request | string, init?: RequestInit) => {
      const url = new URL(typeof request === 'string' ? request : request.url);
      const path = url.pathname.replace(/^\/rpc\/retail\//, '').replace(/^\/rpc\//, '');

      const body = init?.body
        ? Call.parse(
            JSON.parse(new TextDecoder().decode(z.instanceof(ArrayBuffer).parse(init.body))),
          )
        : { json: {} };

      sent.push({ path, input: body.json });

      const [json, meta] = serializer.serialize(answerOf(path, body.json));

      return Response.json({ json, meta });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  setPluginRuntime(null);
});

const settle = () => act(async () => new Promise((done) => setTimeout(done, 50)));

const SESSION = {
  user: { id: 'owner', email: 'owner@demo.mn', fullName: 'Owner', username: null, avatarUrl: null },
  organization: {
    id: 'org',
    name: 'Бүтэн Оргил',
    country: 'MN',
    currency: 'MNT',
    currencies: [],
    timezone: 'Asia/Ulaanbaatar',
  },
  permissions: Object.values(PERMISSIONS),
};

const tab = async () => {
  await render(
    <HostSessionProvider session={SESSION}>
      <PlacePos contentType="retail:place" contentId="branch-1" />
    </HostSessionProvider>,
  );
  await settle();
};

const button = (name: string) =>
  [...document.querySelectorAll('button')].find((each) => each.textContent?.trim() === name);

describe('a place’s Tills tab', () => {
  it('opens the place’s POS, named after it', async () => {
    await tab();
    await click(button('Open its POS'));
    await settle();

    expect(sent.find((call) => call.path === 'pos/create')?.input).toEqual({
      branchId: 'branch-1',
      name: 'Мөрөн агуулах',
    });
    expect(document.body.textContent).toContain('Who works the tills');
  });

  it('saves a change without wiping the rest', async () => {
    poses = [POS];
    await tab();

    expect(document.body.textContent).toContain('Not set up');

    await click(document.querySelector('#setting-banFractions'));
    await click(button('Save'));
    await settle();

    expect(sent.find((call) => call.path === 'pos/update')?.input).toMatchObject({
      id: 'pos-1',
      banFractions: true,
      cashierIds: ['cashier'],
      adminIds: ['owner'],
      paymentTypes: [{ type: 'card', title: 'Карт' }],
      cashierDiscountLimit: 5,
    });
  });

  it('shows the hub’s token once it is issued', async () => {
    poses = [POS];
    await tab();
    await click(button('Issue a token'));
    await settle();

    expect(document.querySelector<HTMLInputElement>('[role="dialog"] input')?.value).toBe(
      'pos_shown-once',
    );
  });
});
