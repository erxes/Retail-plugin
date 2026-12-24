import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { PlaceDetail } from '@/places/PlacePanel.tsx';
import type { PlaceWithGates } from '@/places/usePlaces.ts';
import { button, renderAsOwner, type Sent, standIn } from '~/test/api.tsx';
import { click, settle } from '~/test/render.ts';
import { BOLOR } from './stand-ins.ts';

const WHEN = new Date('2026-12-15T10:00:00Z');

const WAREHOUSE: PlaceWithGates = {
  id: 'place-1',
  branchId: 'big',
  kind: 'warehouse',
  name: 'Big warehouse',
  code: 'BW',
  departmentId: 'wholesale',
  departmentName: 'Wholesale',
  keeperId: null,
  position: 0,
  portalEnabled: false,
  sourceBranchId: null,
  aimag: 'khovsgol',
  address: 'Mörön',
  paymentTypes: [],
  createdBy: 'owner',
  createdAt: WHEN,
  updatedAt: WHEN,
  gates: [],
  oldGates: 0,
};

/** The warehouse the stand-in API holds, and what the card sent it. */
let place = WAREHOUSE;
let sent: Sent[] = [];

beforeEach(() => {
  place = WAREHOUSE;
  sent = standIn((path, input) => {
    switch (path) {
      case 'places/list':
        return { items: [place] };
      case 'places/get':
        return place;
      case 'places/update':
        place = { ...place, ...input, updatedAt: new Date() };

        return place;
      case '/core/v1/auth/me':
        return { user: BOLOR };
      case '/core/v1/users':
        return { data: [BOLOR], nextCursor: null, totalCount: 1 };
      default:
        return { data: [], nextCursor: null, totalCount: 0 };
    }
  });
});

describe('a warehouse’s card', () => {
  it('keeps what is set in its form when a keeper is picked above it', async () => {
    await renderAsOwner(<PlaceDetail contentType="retail:place" contentId="big" />);
    await click(document.querySelector('#place-portalEnabled'));
    await click(button('Pick a keeper'));
    await settle();
    await click(
      [...document.querySelectorAll('[role="option"]')].find((one) =>
        one.textContent?.includes('Bolor'),
      ),
    );
    await settle();

    expect(document.body.textContent).toContain('Bolor Keeper');

    await click(button('Save'));
    await settle();

    expect(sent.filter(({ path }) => path === 'places/update')).toMatchObject([
      { input: { branchId: 'big', keeperId: 'bolor' } },
      { input: { branchId: 'big', portalEnabled: true, address: 'Mörön' } },
    ]);
  });
});
