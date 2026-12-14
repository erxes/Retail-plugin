import { type Client, productIn, stockIn } from './member.ts';

/**
 * A warehouse with a drinks gate its keeper picks and a cold one: water and juice at drinks,
 * milk in the cold, in stock.
 */
export const stockedWarehouse = async (client: Client, keeperId = 'keeper') => {
  const warehouse = await client.places.open({
    kind: 'warehouse',
    name: 'Агуулах',
    gates: [{ name: 'Ундаа', keeperId }, { name: 'Хөргүүр' }],
  });

  const [drinks = '', cold = ''] = warehouse.gates.map((gate) => gate.branchId);
  const water = await productIn(client, 'water', 780_000);
  const milk = await productIn(client, 'milk', 450_000);
  const juice = await productIn(client, 'juice', 1_380_000);
  const branchId = warehouse.branchId;

  await client.productPlaces.set({
    warehouseBranchId: branchId,
    gateBranchId: drinks,
    productIds: [water, juice],
  });
  await client.productPlaces.set({
    warehouseBranchId: branchId,
    gateBranchId: cold,
    productIds: [milk],
  });
  await stockIn(client, branchId, [
    { productId: water, quantity: 6, unitCost: 500_000 },
    { productId: milk, quantity: 20, unitCost: 300_000 },
    { productId: juice, quantity: 10, unitCost: 900_000 },
  ]);

  return { branchId, drinks, cold, water, milk, juice };
};

export type Stocked = Awaited<ReturnType<typeof stockedWarehouse>>;

/** Picks every line of an order's lists in full, or as `picked` says, and finishes them. */
export const pickAll = async (
  client: Client,
  orderId: string,
  picked: Record<string, number> = {},
) => {
  const { items } = await client.pickLists.list({ orderId });

  await items.reduce(async (done, list) => {
    await done;

    const { lines } = await client.pickLists.get({ id: list.id });

    await lines.reduce(async (before, line) => {
      await before;
      await client.pickLists.pick({
        id: list.id,
        lineId: line.id,
        pickedQuantity: picked[line.productId] ?? line.quantity,
      });
    }, Promise.resolve());

    await client.pickLists.finish({ id: list.id, packages: 1 });
  }, Promise.resolve());
};
