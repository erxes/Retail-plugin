import { NuqsTestingAdapter } from 'nuqs/adapters/testing';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '@retail/api/permissions';
import { PlacesPage } from '@/places/PlacesPage.tsx';
import type { Structure } from '@/places/usePlaces.ts';
import { renderAs, type Sent, standIn } from '~/test/api.tsx';
import { click, settle } from '~/test/render.ts';
import { BOLOR } from './stand-ins.ts';

const place = (branchId: string, name: string) => ({
  branchId,
  name,
  code: null,
  aimag: 'khovsgol' as const,
  address: 'Mörön',
  sourceBranchId: null,
  keeperId: null,
  tills: null,
});

const STRUCTURE: Structure = {
  warehouses: [
    {
      ...place('big', 'Big warehouse'),
      gates: [
        { id: 'drinks', name: 'Drinks', keeperId: 'bolor', products: 50 },
        { id: 'cold', name: 'Cold store', keeperId: null, products: 10 },
      ],
      general: 140,
    },
    { ...place('small', 'Small warehouse'), keeperId: 'bolor', gates: [], general: 200, tills: 2 },
  ],
  stores: [
    { ...place('hall', 'Hall'), sourceBranchId: 'big', tills: 1 },
    { ...place('kiosk', 'Kiosk'), tills: 0 },
  ],
};

/** What the member sees, and what the page sent. */
let structure = STRUCTURE;
let sent: Sent[] = [];

beforeEach(() => {
  structure = STRUCTURE;
  sent = standIn((path) => {
    switch (path) {
      case 'places/structure':
        return structure;
      case 'places/list':
        return {
          items: [
            { ...place('big', 'Big warehouse'), kind: 'warehouse' },
            { ...place('small', 'Small warehouse'), kind: 'warehouse' },
            { ...place('hall', 'Hall'), kind: 'store' },
          ],
        };
      case '/core/v1/users':
        return { data: [BOLOR], nextCursor: null, totalCount: 1 };
      case '/core/v1/auth/me':
        return { user: BOLOR };
      default:
        return {};
    }
  });
});

const EVERYTHING = Object.values(PERMISSIONS);

const open = (search = '', permissions: string[] = EVERYTHING) =>
  renderAs(
    permissions,
    <MemoryRouter>
      <NuqsTestingAdapter searchParams={search}>
        <PlacesPage />
      </NuqsTestingAdapter>
    </MemoryRouter>,
  );

/** The lines of a group, each as it reads. */
const linesOf = (group: string) =>
  [...document.querySelectorAll(`section[aria-label="${group}"] li`)].map((line) =>
    line.textContent?.replace(/\s+/g, ' ').trim(),
  );

const groups = () =>
  [...document.querySelectorAll('section')].map((group) => group.getAttribute('aria-label'));

const line = (group: string, name: string) =>
  [...document.querySelectorAll(`section[aria-label="${group}"] li`)].find((one) =>
    one.textContent?.includes(name),
  );

const words = (element: Element | undefined, text: string) =>
  [...(element?.querySelectorAll('button') ?? [])].find((one) => one.textContent?.includes(text));

const changes = () => sent.filter(({ path }) => path.startsWith('places/update'));

describe('the places page', () => {
  it('has a line per gate with its keeper and its products, and one for the goods at none', async () => {
    await open();

    expect(groups()).toEqual(['Big warehouse', 'Small warehouse', 'Stores']);
    expect(linesOf('Big warehouse')).toEqual([
      'DrinksBBolor Keeper50 products',
      'Cold storePick a keeper10 products',
      'General listthe goods at no gatePick a keeper140 products',
    ]);
    expect(linesOf('Small warehouse')).toEqual([
      'General listno gates: one keeper picks all the goodsBBolor Keeper200 products',
    ]);
  });

  it('has a line per store with the warehouse that supplies it and its tills', async () => {
    await open();

    expect(linesOf('Stores')).toEqual([
      'HallKhövsgöl, MörönGoods from Big warehouse1 tills',
      'KioskKhövsgöl, MörönPick where it gets goodsNo tills connected',
    ]);
  });

  it('hands a gate’s list, and the general one, to a keeper picked in the line', async () => {
    await open();

    for (const name of ['Cold store', 'General list']) {
      await click(words(line('Big warehouse', name), 'Pick a keeper'));
      await settle();
      await click(
        [...document.querySelectorAll('[role="option"]')].find((one) =>
          one.textContent?.includes('Bolor'),
        ),
      );
      await settle();
    }

    expect(changes()).toEqual([
      { path: 'places/updateGate', input: { id: 'cold', keeperId: 'bolor' } },
      { path: 'places/update', input: { branchId: 'big', keeperId: 'bolor' } },
    ]);
  });

  it('gives a store the warehouse picked in its line', async () => {
    await open();
    await click(words(line('Stores', 'Kiosk'), 'Pick where'));
    await settle();
    await click(
      [...document.querySelectorAll('[role="option"]')].find(
        (one) => one.textContent === 'Small warehouse',
      ),
    );
    await settle();

    expect(changes()).toEqual([
      { path: 'places/update', input: { branchId: 'kiosk', sourceBranchId: 'small' } },
    ]);
  });

  it('names the warehouse that supplies a store to who works only at the store', async () => {
    structure = { ...STRUCTURE, warehouses: [], stores: STRUCTURE.stores.slice(0, 1) };
    await open();

    expect(groups()).toEqual(['Stores']);
    expect(linesOf('Stores')).toEqual(['HallKhövsgöl, MörönGoods from Big warehouse1 tills']);
  });

  it.each([
    ['a warehouse by a gate of its', 'cold', ['Big warehouse']],
    ['a store by its name', 'kio', ['Stores']],
    ['nothing of a name nobody has', 'nowhere', []],
  ])('finds %s', async (_what, search, found) => {
    await open(`?searchValue=${search}`);

    expect(groups()).toEqual(found);
    expect(document.body.textContent?.includes('Nothing matches these filters')).toBe(
      found.length === 0,
    );
  });

  it('shows who may not change places what is so, and nothing to press', async () => {
    await open('', [PERMISSIONS.stockView]);

    expect(linesOf('Big warehouse')[1]).toBe('Cold storeNo keeper10 products');
    expect(linesOf('Stores')[1]).toContain('No warehouse supplies it');

    for (const name of ['Open a warehouse', 'Add a gate', 'Open a store', 'Pick a keeper'])
      expect(words(document.body, name)).toBeUndefined();
  });
});
