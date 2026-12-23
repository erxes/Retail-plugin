import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { failure, notFound } from './answers.ts';

// Core's product catalog for tests: products and categories as core answers them at
// /core/v1/products and /core/v1/product-categories, with the rules a plugin meets there.

const PLUGIN = 'retail';

const SubUnit = z.object({ unit: z.string(), ratio: z.number() });

const ProductInput = z.object({
  kind: z.enum(['goods', 'service']).optional(),
  name: z.string().optional(),
  code: z.string().nullable().optional(),
  categoryId: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  unit: z.string().optional(),
  subUnits: z.array(SubUnit).optional(),
  stockTracking: z.enum(['none', 'lot', 'serial']).optional(),
  price: z.number().optional(),
  currency: z.string().optional(),
  weightGrams: z.number().nullable().optional(),
  barcodes: z.array(z.string()).optional(),
});

type ProductInput = z.infer<typeof ProductInput>;

const Use = z.object({ ids: z.array(z.string()), used: z.boolean() });

let last = 0;

/** Now, past the last change made, so newest-first is the order things were made in. */
const nextMoment = () => {
  last = Math.max(last + 1, Date.now());

  return new Date(last).toISOString();
};

const newProduct = (input: ProductInput) => {
  const now = nextMoment();

  return {
    id: randomUUID(),
    kind: input.kind ?? 'goods',
    status: 'active' as 'active' | 'archived',
    name: input.name ?? '',
    shortName: null,
    code: input.code ?? null,
    categoryId: input.categoryId ?? null,
    description: input.description ?? null,
    unit: input.unit ?? 'pcs',
    subUnits: input.subUnits ?? [],
    stockTracking: input.stockTracking ?? 'none',
    price: input.price ?? 0,
    currency: input.currency ?? 'MNT',
    imageIds: [] as string[],
    weightGrams: input.weightGrams ?? null,
    lengthMm: null,
    widthMm: null,
    heightMm: null,
    parentId: null,
    variantOptions: {},
    plugins: [PLUGIN],
    barcodes: input.barcodes ?? [],
    tagIds: [] as string[],
    createdAt: now,
    updatedAt: now,
    archivedAt: null as string | null,
  };
};

export type FakeProduct = ReturnType<typeof newProduct>;

export interface Category {
  id: string;
  name: string;
  code: string | null;
  parentId: string | null;
  createdAt: string;
}

export interface Catalog {
  products: Map<string, FakeProduct>;
  categories: Map<string, Category>;
}

const shown = (product: FakeProduct) => ({
  ...product,
  barcode: product.barcodes[0] ?? null,
  values: {},
});

const codeTaken = ({ products }: Catalog, code: string | null | undefined, except: string) =>
  code ? [...products.values()].find((one) => one.code === code && one.id !== except) : undefined;

/** A category and every one under it. */
const within = ({ categories }: Catalog, categoryId: string) => {
  const ids = new Set([categoryId]);
  let grew = true;

  while (grew) {
    grew = false;

    for (const { id, parentId } of categories.values())
      if (parentId && ids.has(parentId) && !ids.has(id)) {
        ids.add(id);
        grew = true;
      }
  }

  return ids;
};

/** The one filter retail sends: products changed since the start of a day. */
const ChangedSince = z.object({
  rules: z.tuple([
    z.object({
      path: z.literal('subject.updatedAt'),
      op: z.literal('gte'),
      value: z.iso.date(),
    }),
  ]),
});

const matching = (catalog: Catalog, url: URL) => {
  const filter = url.searchParams.get('filter');
  const since = filter ? ChangedSince.parse(JSON.parse(filter)).rules[0].value : '';

  const search = url.searchParams.get('search')?.toLowerCase();
  const status = url.searchParams.get('status') ?? 'active';
  const categoryId = url.searchParams.get('categoryId');
  const all = url.searchParams.get('all') === 'true';
  const inCategory = categoryId ? within(catalog, categoryId) : undefined;

  return [...catalog.products.values()]
    .filter(
      (one) =>
        one.status === status &&
        one.updatedAt >= since &&
        (all || one.plugins.includes(PLUGIN)) &&
        (!inCategory || (one.categoryId !== null && inCategory.has(one.categoryId))) &&
        (!search ||
          [one.name, one.code ?? '', ...one.barcodes].some((text) =>
            text.toLowerCase().includes(search),
          )),
    )
    .toSorted((one, other) => other.createdAt.localeCompare(one.createdAt));
};

const list = (catalog: Catalog, url: URL) => {
  const found = matching(catalog, url);
  const limit = Math.min(Number(url.searchParams.get('limit') ?? 30), 100);
  const cursor = url.searchParams.get('cursor');
  const start = cursor ? found.findIndex((one) => one.id === cursor) + 1 : 0;
  const page = found.slice(start, start + limit);

  return Response.json({
    data: page.map(shown),
    pageInfo: {
      hasNextPage: start + limit < found.length,
      hasPreviousPage: start > 0,
      startCursor: page[0]?.id ?? null,
      endCursor: page.at(-1)?.id ?? null,
    },
    ...(cursor ? {} : { totalCount: found.length }),
  });
};

const save = async (catalog: Catalog, request: Request, before?: FakeProduct) => {
  const input = ProductInput.parse(await request.json());
  const taken = codeTaken(catalog, input.code, before?.id ?? '');

  if (taken) return failure(409, 'TAKEN', 'Code taken', { field: 'code', id: taken.id });

  if (input.categoryId && !catalog.categories.has(input.categoryId))
    return failure(400, 'INVALID_CATEGORY', 'No such category');

  const saved = before ? { ...before, ...input, updatedAt: nextMoment() } : newProduct(input);

  catalog.products.set(saved.id, saved);

  return Response.json(shown(saved), { status: before ? 200 : 201 });
};

const archive = (catalog: Catalog, product: FakeProduct, archived: boolean) => {
  const changed = {
    ...product,
    status: archived ? ('archived' as const) : ('active' as const),
    archivedAt: archived ? nextMoment() : null,
    updatedAt: nextMoment(),
  };

  catalog.products.set(product.id, changed);

  return Response.json(shown(changed));
};

const use = async (catalog: Catalog, request: Request) => {
  const input = Use.parse(await request.json());

  const data = input.ids.flatMap((id) => {
    const product = catalog.products.get(id);

    if (!product) return [];

    const plugins = product.plugins.filter((one) => one !== PLUGIN);

    const changed = {
      ...product,
      plugins: input.used ? [...plugins, PLUGIN] : plugins,
      updatedAt: nextMoment(),
    };

    catalog.products.set(id, changed);

    return [changed];
  });

  return Response.json({ data });
};

const one = (catalog: Catalog, request: Request, id: string, action: string | undefined) => {
  const found = catalog.products.get(id);

  if (!found) return notFound();

  if (action === 'archive') return archive(catalog, found, true);

  if (action === 'restore') return archive(catalog, found, false);

  if (request.method === 'PATCH') return save(catalog, request, found);

  return Response.json(shown(found));
};

/** Core's answer to a product request, or undefined for another path. */
export const answerProducts = (catalog: Catalog, request: Request) => {
  const url = new URL(request.url);
  const { pathname } = url;
  const product = /^\/core\/v1\/products\/([^/]+?)(?:\/(archive|restore))?$/.exec(pathname);

  if (pathname === '/core/v1/products/lookup')
    return Response.json({
      data: (url.searchParams.get('ids') ?? '').split(',').flatMap((id) => {
        const found = catalog.products.get(id);

        return found ? [shown(found)] : [];
      }),
    });

  if (pathname === '/core/v1/products/use') return use(catalog, request);

  if (pathname === '/core/v1/products')
    return request.method === 'POST' ? save(catalog, request) : list(catalog, url);

  return product
    ? one(catalog, request, decodeURIComponent(product[1] ?? ''), product[2])
    : undefined;
};

/** A product someone made in core's own Products page, which retail doesn't use yet. */
export const productInCore = (catalog: Catalog, input: ProductInput) => {
  const product = { ...newProduct(input), plugins: [] };

  catalog.products.set(product.id, product);

  return product.id;
};
