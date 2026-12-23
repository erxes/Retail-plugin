import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { clientAs, productIn, placeAt } from '#/test/member.ts';

const DAY = 86_400_000;

describe('price lists', () => {
  it('prices a line at the lowest price for its branch, quantity and date', async () => {
    const client = clientAs('org-prices');
    await placeAt(client, 'store');
    const cola = await productIn(client, 'cola', 3000);
    const water = await productIn(client, 'water');

    await client.priceLists.create({
      name: 'Бөөний үнэ',
      items: [
        { productId: cola, minQuantity: 1, price: 2900 },
        { productId: cola, minQuantity: 12, price: 2500 },
        { productId: water, price: 1000 },
      ],
    });
    await client.priceLists.create({
      name: 'Салбар 2',
      branchId: 'branch-2',
      items: [{ productId: cola, price: 2700 }],
    });
    await client.priceLists.create({
      name: 'Ирэх долоо хоног',
      startsAt: new Date(Date.now() + DAY),
      items: [{ productId: cola, price: 1000 }],
    });
    await client.priceLists.create({
      name: 'Өнгөрсөн',
      startsAt: new Date(Date.now() - 2 * DAY),
      endsAt: new Date(Date.now() - DAY),
      items: [{ productId: cola, price: 1000 }],
    });

    const archived = await client.priceLists.create({
      name: 'Хуучин',
      items: [{ productId: cola, price: 1000 }],
    });

    await client.priceLists.setStatus({ id: archived.id, status: 'archived' });

    const quote = async (branchId: string, lines: { productId: string; quantity: number }[]) =>
      (await client.prices.quote({ branchId, lines })).data.map((line) => line.unitPrice);

    await expect(quote('store', [{ productId: cola, quantity: 1 }])).resolves.toEqual([2900]);
    await expect(quote('branch-2', [{ productId: cola, quantity: 1 }])).resolves.toEqual([2700]);
    await expect(
      quote('store', [
        { productId: cola, quantity: 6 },
        { productId: cola, quantity: 6 },
      ]),
    ).resolves.toEqual([2500, 2500]);
    await expect(quote('store', [{ productId: water, quantity: 1 }])).resolves.toEqual([1000]);

    const order = await client.orders.create({
      kind: 'pos',
      branchId: 'store',
      lines: [{ productId: cola, quantity: 12 }],
    });

    expect(order).toMatchObject({ subtotal: 30000, lines: [{ unitPrice: 2500 }] });
  });

  it('refuses a line with no price', async () => {
    const client = clientAs('org-no-price');
    await placeAt(client, 'store');
    const water = await productIn(client, 'water');

    await expect(
      client.orders.create({
        kind: 'pos',
        branchId: 'store',
        lines: [{ productId: water, quantity: 1 }],
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST', message: 'water has no price' });
  });

  it('prices fractional quantities to the minor unit', async () => {
    const client = clientAs('org-fraction');
    await placeAt(client, 'store');
    const cheese = await productIn(client, 'cheese', 32990);

    const order = await client.orders.create({
      kind: 'pos',
      branchId: 'store',
      lines: [{ productId: cheese, quantity: 0.335 }],
    });

    expect(order).toMatchObject({ subtotal: 11052, lines: [{ quantity: 0.335, amount: 11052 }] });
  });

  it('refuses two prices for one quantity and a product that does not exist', async () => {
    const client = clientAs('org-price-checks');
    await placeAt(client, 'store');
    const cola = await productIn(client, 'cola', 3000);

    await expect(
      client.priceLists.create({
        name: 'Давхар',
        items: [
          { productId: cola, minQuantity: 1, price: 2900 },
          { productId: cola, minQuantity: 1.0001, price: 2800 },
        ],
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      client.priceLists.create({ name: 'Байхгүй', items: [{ productId: 'nope', price: 100 }] }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      client.priceLists.create({
        name: 'Буруу огноо',
        startsAt: new Date(Date.now() + DAY),
        endsAt: new Date(),
        items: [],
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('lets only who manages prices change a price list', async () => {
    const owner = clientAs('org-price-perm');
    await placeAt(owner, 'store');
    const cashier = clientAs('org-price-perm', [PERMISSIONS.orderView, PERMISSIONS.orderSell]);
    const list = await owner.priceLists.create({ name: 'Үндсэн', items: [] });

    await expect(cashier.priceLists.create({ name: 'Миний', items: [] })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(cashier.priceLists.remove({ id: list.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(cashier.priceLists.get({ id: list.id })).resolves.toMatchObject({
      name: 'Үндсэн',
    });
  });
});
