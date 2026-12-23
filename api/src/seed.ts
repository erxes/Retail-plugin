// Test goods for an organisation that has retail: a warehouse with two gates and its hall,
// categories, suppliers and shops, products in core's catalog with barcodes and boxes, their
// opening stock in core (dairy in lots with expiry dates), a wholesale price list, a delivery
// vehicle and a few buyers. Runs again without making anything twice. `pnpm seed <organisation id>`.
import type { PluginMember } from '@erxes/plugin-sdk';
import { createRouterClient } from '@orpc/server';
import { z } from 'zod';
import { core } from '#/core.ts';
import { inTurn } from '#/db/client.ts';
import { logger } from '#/logger.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { webRouter } from '#/router.ts';

const orgId = z.string().min(1, 'Name the organisation: pnpm seed <id>').parse(process.argv[2]);

const members = await core.forOrg(orgId).users.list({ limit: 50 });
const owner = members.data.find((user) => user.role === 'owner') ?? members.data[0];

if (!owner) throw new Error('The organisation has no member to seed as');

const permissions = Object.values(PERMISSIONS);
const allowed = new Set<string>(permissions);

const member: PluginMember = {
  userId: owner.id,
  orgId,
  role: 'owner',
  permissions,
  can: (action) => allowed.has(action),
  tier: 'pro',
  access: 'full',
  canChange: () => true,
  saas: false,
  bundles: [],
};

const client = createRouterClient(webRouter, { context: { member } });

/** An EAN-13 under Mongolia's GS1 prefix 865, with its check digit. */
const ean = (item: number) => {
  const body = `865${String(400_000_000 + item).padStart(9, '0')}`;

  const sum = body
    .split('')
    .reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);

  return `${body}${(10 - (sum % 10)) % 10}`;
};

const CATEGORIES = [
  { code: 'drinks', name: 'Ундаа, ус' },
  { code: 'dairy', name: 'Сүүн бүтээгдэхүүн' },
  { code: 'grains', name: 'Гурил, будаа, гоймон' },
  { code: 'bakery', name: 'Талх, чихэр, жигнэмэг' },
  { code: 'alcohol', name: 'Архи, пиво' },
  { code: 'household', name: 'Ахуйн бараа' },
];

const SUPPLIERS = [
  { primaryName: 'Кока-Кола Монгол ХХК', registerNumber: '2011111' },
  { primaryName: 'Сүү ХК', registerNumber: '2022222' },
  { primaryName: 'Алтан Тариа ХХК', registerNumber: '2033333' },
  { primaryName: 'Талх Чихэр ХК', registerNumber: '2044444' },
  { primaryName: 'Гэрэлт Пиво ХХК', registerNumber: '2055555' },
  { primaryName: 'Номин Трейд ХХК', registerNumber: '2066666' },
];

const SHOPS = [
  { primaryName: 'Сэлэнгэ хүнс ХХК', registerNumber: '6123456', primaryPhone: '70112233' },
  { primaryName: 'Хархорин маркет ХХК', registerNumber: '5987654', primaryPhone: '70334455' },
];

const BUYERS = [
  { firstName: 'Бат-Эрдэнэ', primaryPhone: '99112233' },
  { firstName: 'Сарнай', primaryPhone: '88001122' },
];

/** Code, name, category, supplier, price ₮, pieces in a box, grams, opening stock, gate. */
const PRODUCTS: [string, string, string, number, number, number | null, number, number, 0 | 1][] = [
  ['COKE-15', 'Coca-Cola 1.5л', 'drinks', 0, 3900, 6, 1600, 120, 0],
  ['COKE-05', 'Coca-Cola 0.5л', 'drinks', 0, 2200, 12, 560, 144, 0],
  ['FANTA-15', 'Fanta 1.5л', 'drinks', 0, 3700, 6, 1600, 60, 0],
  ['WATER-15', 'Ус 1.5л', 'drinks', 0, 1500, 6, 1550, 180, 0],
  ['MILK-1', 'Сүү 1л', 'dairy', 1, 3500, 12, 1050, 96, 1],
  ['TARAG-05', 'Тараг 0.5л', 'dairy', 1, 2800, 12, 530, 72, 1],
  ['GURIL-25', 'Гурил 1-р зэрэг 25кг', 'grains', 2, 52000, null, 25000, 30, 1],
  ['BUDAA-1', 'Будаа 1кг', 'grains', 2, 4200, 10, 1000, 80, 1],
  ['JIGNEMEG-200', 'Жигнэмэг 200г', 'bakery', 3, 2900, 24, 200, 96, 1],
  ['BEER-05', 'Шар айраг 0.5л лааз', 'alcohol', 4, 4500, 24, 540, 96, 0],
  ['VODKA-05', 'Архи 0.5л', 'alcohol', 4, 28000, 20, 900, 40, 0],
  ['SOAP-90', 'Саван 90г', 'household', 5, 2400, 48, 90, 96, 0],
];

const PAYMENT_TYPES = [
  { type: 'khanbank', title: 'ХасБанк шилжүүлэг' },
  { type: 'golomt', title: 'Голомт шилжүүлэг' },
];

const warehouseOf = async () => {
  const [found] = (await client.places.list({ kind: 'warehouse' })).items;

  const opened = found
    ? await client.places.get({ branchId: found.branchId })
    : await client.places.open({
        kind: 'warehouse',
        name: 'Мөрөн агуулах',
        departmentName: 'Бөөний борлуулалт',
        aimag: 'khovsgol',
        address: 'Мөрөн сум',
        gates: [{ name: 'Ундааны хаалга' }, { name: 'Хүнсний хаалга' }],
      });

  if (opened.paymentTypes.length === 0)
    await client.places.update({ branchId: opened.branchId, paymentTypes: PAYMENT_TYPES });

  return { branchId: opened.branchId, gates: opened.gates.map((gate) => gate.id) };
};

/** The warehouse's own hall: a store with tills that asks it for goods. */
const hallOf = async (sourceBranchId: string) => {
  const [found] = (await client.places.list({ kind: 'store' })).items;

  if (found) return found.branchId;

  return (
    await client.places.open({
      kind: 'store',
      name: 'Мөрөн заал',
      departmentName: 'Жижиглэн',
      aimag: 'khovsgol',
      address: 'Мөрөн сум, төв зах',
      withPos: true,
      sourceBranchId,
    })
  ).branchId;
};

const categoryIds = async () => {
  const ids = new Map(
    (await client.productCategories.list({})).data.map((one) => [one.code ?? '', one.id]),
  );

  await inTurn(
    CATEGORIES.filter((category) => !ids.has(category.code)),
    async (category) => {
      ids.set(category.code, (await client.productCategories.create(category)).id);
    },
  );

  return ids;
};

const companyIds = async () => {
  const ids = new Map(
    (await client.companies.list({ limit: 200 })).data.map((one) => [one.registerNumber, one.id]),
  );

  await inTurn(
    [...SUPPLIERS, ...SHOPS].filter((company) => !ids.has(company.registerNumber)),
    async (company) => {
      ids.set(company.registerNumber, (await client.companies.create(company)).id);
    },
  );

  return ids;
};

const productIds = async (
  categories: Map<string, string>,
  companies: Map<string | null, string>,
) => {
  const known = new Map(
    (await client.products.list({ limit: 100 })).data.map((one) => [one.code, one.id]),
  );

  const made = await inTurn(
    [...PRODUCTS.entries()].filter(([, row]) => !known.has(row[0])),
    async ([index, row]) => {
      const [code, name, category, supplier, price, packSize, weightGrams] = row;

      const product = await client.products.create({
        code,
        name,
        barcode: ean(index + 1),
        categoryId: categories.get(category) ?? null,
        price: price * 100,
        packSize,
        weightGrams,
        stockTracking: category === 'dairy' ? 'lot' : 'none',
        supplierId: companies.get(SUPPLIERS[supplier]?.registerNumber ?? null) ?? null,
        alcohol: category === 'alcohol',
        cityTax: category === 'alcohol',
      });

      known.set(code, product.id);

      return { id: product.id, row };
    },
  );

  return { known, made };
};

const DAY_MS = 86_400_000;

const warehouse = await warehouseOf();
const hall = await hallOf(warehouse.branchId);
const companies = await companyIds();
const { known, made } = await productIds(await categoryIds(), companies);

await inTurn([...warehouse.gates.entries()], async ([gate, gateId]) => {
  const ids = PRODUCTS.filter((row) => row[8] === gate).flatMap((row) => known.get(row[0]) ?? []);

  if (ids.length)
    await client.productPlaces.set({
      warehouseBranchId: warehouse.branchId,
      gateId,
      productIds: ids,
    });
});

if ((await client.vehicles.list({})).items.length === 0)
  await client.vehicles.create({
    plate: '02-12 ХӨА',
    name: 'Porter',
    capacityKg: 1500,
    branchId: warehouse.branchId,
  });

const shop = companies.get(SHOPS[0]?.registerNumber ?? null);
const stores = (await client.b2bStores.list({ limit: 200 })).items;

if (shop && !stores.some((store) => store.companyId === shop)) {
  const store = await client.b2bStores.create({ companyId: shop, address: 'Мөрөн, 5-р баг' });

  await client.b2bStores.approve({ id: store.id, creditLimit: 100_000_000, creditDays: 14 });
}

if (made.length) {
  const opening = await client.stockDocuments.create({
    kind: 'receipt',
    branchId: warehouse.branchId,
    note: 'Туршилтын эхний үлдэгдэл',
    lines: made.map(({ id, row }) => ({
      productId: id,
      quantity: row[7],
      unitCost: Math.round(row[4] * 0.75) * 100,
      ...(row[2] === 'dairy'
        ? { lotNumber: `LOT-${row[0]}`, expiresAt: new Date(Date.now() + 10 * DAY_MS) }
        : {}),
    })),
  });

  await client.stockDocuments.post({ id: opening.id });
}

const lists = (await client.priceLists.list({ limit: 50 })).data;

if (!lists.some((list) => list.name === 'Бөөний үнэ')) {
  const tier = (code: string, minQuantity: number, off: number) => {
    const row = PRODUCTS.find((one) => one[0] === code);
    const productId = known.get(code);

    return row && productId
      ? [{ productId, minQuantity, price: Math.round(row[4] * (1 - off)) * 100 }]
      : [];
  };

  await client.priceLists.create({
    name: 'Бөөний үнэ',
    items: ['COKE-15', 'COKE-05', 'FANTA-15', 'WATER-15'].flatMap((code) => [
      ...tier(code, 6, 0.08),
      ...tier(code, 24, 0.12),
    ]),
  });
}

const phones = new Set(
  (await client.customers.list({ limit: 200 })).data.map((one) => one.primaryPhone),
);

await inTurn(
  BUYERS.filter((buyer) => !phones.has(buyer.primaryPhone)),
  (buyer) => client.customers.create(buyer),
);

logger.info({ orgId, hall, products: made.length, total: known.size }, 'seeded test goods');

process.exit(0);
