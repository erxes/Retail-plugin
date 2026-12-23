import { describe, expect, it } from 'vite-plus/test';
import { importOpening } from '#/modules/stock/opening.ts';
import { fakeCore } from '#/test/core.ts';
import { balanceOf, clientAs, placeAt, productIn } from '#/test/member.ts';

const fake = fakeCore();

/** A file's rows as core sends them: each cell a column filled in, the empty ones left out. */
type Row = Partial<
  Record<'place' | 'productCode' | 'unit' | 'quantity' | 'lotNumber' | 'expiresOn', string>
>;

const batch = (
  orgId: string,
  rows: Row[],
  { dryRun = true, requestId = 'request-1', importId = 'import-1', from = 2 } = {},
) => ({
  orgId,
  userId: `user-${orgId}`,
  requestId,
  importId,
  dryRun,
  rows: rows.map((row, index) => ({
    rowNumber: from + index,
    values: Object.fromEntries(
      Object.entries(row).flatMap(([key, value]) => (value === undefined ? [] : [[key, value]])),
    ),
  })),
});

describe('opening stock from a file', () => {
  it('checks 5,000 rows without moving stock, then stocks them once per batch', async () => {
    const orgId = 'org-opening';
    const client = clientAs(orgId);

    await placeAt(client, 'moron', 'warehouse');

    const codes = Array.from({ length: 10 }, (_, index) => `P${index}`);

    await Promise.all(codes.map((code) => productIn(client, code, 100_000)));

    const water = await productIn(client, 'water', 200_000);

    // 5,000 rows: 10 products in 500 lots each; then three bad rows.
    const rows = [
      ...codes.flatMap((code) =>
        Array.from({ length: 500 }, (_, lot) => ({
          place: 'moron',
          productCode: code,
          unit: 'pcs',
          quantity: '2',
          lotNumber: `${code}-L${lot}`,
          expiresOn: '2027-12-31',
        })),
      ),
      { place: 'moron', productCode: 'nope', quantity: '1' },
      { place: 'Хархорин', productCode: 'water', quantity: '1' },
      { place: 'moron', productCode: 'P1', quantity: '1', lotNumber: 'P1-L0' },
    ];

    const checked = await importOpening(batch(orgId, rows));

    expect(checked).toHaveLength(5003);
    expect(checked.filter((row) => row.action === 'create')).toHaveLength(5000);
    expect(checked.filter((row) => row.action === 'error')).toEqual([
      { rowNumber: 5002, action: 'error', error: 'No product with code “nope”' },
      {
        rowNumber: 5003,
        action: 'error',
        error: 'No warehouse or store “Хархорин” you work at',
      },
      {
        rowNumber: 5004,
        action: 'error',
        error: 'The same product and lot are on another row of this place',
      },
    ]);
    // A check changes nothing.
    await expect(balanceOf(client, water, 'moron')).resolves.toMatchObject({ quantity: 0 });
    await expect(client.stockDocuments.list({})).resolves.toMatchObject({ items: [] });

    const first = [
      { place: 'MORON', productCode: 'water', unit: 'pcs', quantity: '1,200' },
      { place: 'moron', productCode: 'P0', quantity: '5', lotNumber: 'A', expiresOn: '2027-01-31' },
    ];

    const stocked = await importOpening(batch(orgId, first, { dryRun: false }));

    expect(stocked.map((row) => row.action)).toEqual(['create', 'create']);
    expect(stocked[0]?.recordId).toBe(stocked[1]?.recordId);
    await expect(balanceOf(client, water, 'moron')).resolves.toMatchObject({ quantity: 1200 });

    // The batch sent again after it broke off stocks nothing twice.
    await expect(importOpening(batch(orgId, first, { dryRun: false }))).resolves.toMatchObject([
      { action: 'create', recordId: stocked[0]?.recordId },
      { action: 'create', recordId: stocked[0]?.recordId },
    ]);
    await expect(balanceOf(client, water, 'moron')).resolves.toMatchObject({ quantity: 1200 });

    // The next batch of the same import goes on; another import finds the water in stock.
    await expect(
      importOpening(
        batch(orgId, [{ place: 'moron', productCode: 'P0', quantity: '3', lotNumber: 'B' }], {
          dryRun: false,
          requestId: 'request-2',
        }),
      ),
    ).resolves.toMatchObject([{ action: 'create' }]);
    await expect(
      importOpening(
        batch(orgId, [{ place: 'moron', productCode: 'water', quantity: '5' }], {
          importId: 'import-2',
        }),
      ),
    ).resolves.toMatchObject([
      {
        action: 'error',
        error: 'The place has this product in stock: an opening balance goes where there is none',
      },
    ]);
    await expect(
      importOpening(
        batch(orgId, [{ place: 'moron', productCode: 'water', unit: 'kg', quantity: '0' }]),
      ),
    ).resolves.toMatchObject([{ action: 'error', error: 'water is kept in pcs, not kg' }]);

    // A member kept to another branch stocks none of this one.
    fake.restrict('elsewhere', ['kharkhorin']);
    await expect(
      importOpening({
        ...batch(orgId, [{ place: 'moron', productCode: 'P9', quantity: '1' }]),
        userId: 'elsewhere',
      }),
    ).resolves.toMatchObject([{ action: 'error' }]);
  });
});
