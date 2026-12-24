import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { PlacePos } from '@/pos/PlacePos.tsx';
import { button, renderAsOwner, type Sent, standIn } from '~/test/api.tsx';
import { click, settle } from '~/test/render.ts';
import { DEVICE, POS, WHEN } from './stand-ins.ts';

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
    case 'posDevices/list':
      return { items: poses.length > 0 ? [DEVICE] : [] };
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

    expect(document.body.textContent).toContain('Till 1');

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
});
