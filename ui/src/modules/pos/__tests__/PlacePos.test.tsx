import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { PlacePos } from '@/pos/PlacePos.tsx';
import { button, renderAsOwner, type Sent, standIn } from '~/test/api.tsx';
import { click, settle } from '~/test/render.ts';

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

/** What the stand-in API holds and what the page sent it, by procedure. */
let poses: (typeof POS)[] = [];
let sent: Sent[] = [];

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
  sent = standIn(answerOf);
});

const tab = async () => {
  await renderAsOwner(<PlacePos contentType="retail:place" contentId="branch-1" />);
};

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
