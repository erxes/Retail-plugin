import { type Client, productIn, stockIn } from './member.ts';

/**
 * A warehouse with a drinks gate its keeper picks and a cold one: water and juice at drinks,
 * milk in the cold, in stock.
 */
export const stockedWarehouse = async (client: Client, keeperId = 'keeper') => {
  const warehouse = await client.places.open({
    kind: 'warehouse',
    aimag: 'khovsgol',
    name: 'Агуулах',
    departmentName: 'Бөөний',
    gates: [{ name: 'Ундаа', keeperId }, { name: 'Хөргүүр' }],
  });

  const [drinks = '', cold = ''] = warehouse.gates.map((gate) => gate.id);
  const water = await productIn(client, 'water', 780_000);
  const milk = await productIn(client, 'milk', 450_000);
  const juice = await productIn(client, 'juice', 1_380_000);
  const branchId = warehouse.branchId;

  await client.productPlaces.set({
    warehouseBranchId: branchId,
    gateId: drinks,
    productIds: [water, juice],
  });
  await client.productPlaces.set({ warehouseBranchId: branchId, gateId: cold, productIds: [milk] });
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

/**
 * Мөрөн агуулах with one gate and weighed goods in stock: water at 6 kg a pack of 12, flour at
 * 25 kg a sack.
 */
export const depot = async (client: Client) => {
  const warehouse = await client.places.open({
    kind: 'warehouse',
    aimag: 'khovsgol',
    name: 'Мөрөн агуулах',
    departmentName: 'Бөөний',
    gates: [{ name: 'Хүнс' }],
  });

  const [gate = ''] = warehouse.gates.map((one) => one.id);

  const water = await client.products.create({
    code: 'water',
    name: 'Цэвэр ус 0.5л',
    price: 78_000,
    packSize: 12,
    weightGrams: 500,
  });

  const flour = await client.products.create({
    code: 'flour',
    name: 'Гурил 25кг',
    price: 4_500_000,
    weightGrams: 25_000,
  });

  await client.productPlaces.set({
    warehouseBranchId: warehouse.branchId,
    gateId: gate,
    productIds: [water.id, flour.id],
  });
  await stockIn(client, warehouse.branchId, [
    { productId: water.id, quantity: 1200, unitCost: 50_000 },
    { productId: flour.id, quantity: 100, unitCost: 3_000_000 },
  ]);

  return { branchId: warehouse.branchId, gate, water: water.id, flour: flour.id };
};

export type Depot = Awaited<ReturnType<typeof depot>>;

/** A shop's order for a day, accepted and, unless `ready` is false, picked in full. */
export const acceptedOrder = async (
  client: Client,
  at: Depot,
  order: { companyId: string; lines: { productId: string; quantity: number }[] },
  {
    date = '2027-03-10',
    ready = true,
    payment = 'cod',
  }: { date?: string; ready?: boolean; payment?: 'cod' | 'credit' } = {},
) => {
  const draft = await client.orders.create({
    kind: 'rep',
    branchId: at.branchId,
    deliveryDate: date,
    payment,
    ...order,
  });

  await client.orders.accept({ id: draft.id });

  if (ready) await pickAll(client, draft.id);

  return draft;
};
