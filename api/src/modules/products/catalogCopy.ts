import { createHash } from 'node:crypto';
import type { ProductCategory } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { core } from '#/core.ts';
import { allPages } from '#/paging.ts';
import { catalogOf, type CoreProduct, lineProduct, lookupProducts } from './core.ts';

// Each organisation's catalog, kept whole in memory. Core lists products 100 at a time, so reading
// the 13,000 of a distributor takes 130 calls, one after another. The first read makes them; a
// later one asks core only for the products that changed since, a call or two on most days.

/** A product as a list of them needs it. */
export type CatalogProduct = Pick<
  CoreProduct,
  | 'id'
  | 'name'
  | 'shortName'
  | 'code'
  | 'barcodes'
  | 'categoryId'
  | 'unit'
  | 'subUnits'
  | 'price'
  | 'weightGrams'
  | 'status'
  | 'updatedAt'
>;

type Category = Pick<ProductCategory, 'id' | 'code' | 'name' | 'parentId'>;

export interface CatalogCopy {
  /** Every active product retail uses, by name. */
  products: CatalogProduct[];
  categories: Category[];
  /** Moves when a product or a category does: a till pulls its config again by it. */
  stamp: string;
}

interface Read extends CatalogCopy {
  askedAt: number;
  tookMs: number;
}

interface Kept {
  read?: Read;
  /** Counts retail's own changes: a read that began before the last one is asked again. */
  changes: number;
  readAt: number;
  asking?: { changes: number; answer: Promise<Read> } | undefined;
}

/** How long a copy answers before core is asked what changed in it. */
const FRESH_MS = 15_000;

/** Asking takes at most a twentieth of the time, on the day a whole catalog is imported too. */
const REST = 20;

/** Products kept over every organisation; past it, the catalog unread the longest goes first. */
const KEEP_MAX = 200_000;

const DAY_MS = 86_400_000;

const kept = new Map<string, Kept>();

const slim = (product: CoreProduct): CatalogProduct => ({
  id: product.id,
  name: product.name,
  shortName: product.shortName,
  code: product.code,
  barcodes: product.barcodes,
  categoryId: product.categoryId,
  unit: product.unit,
  subUnits: product.subUnits,
  price: product.price,
  weightGrams: product.weightGrams,
  status: product.status,
  updatedAt: product.updatedAt,
});

const byName = new Intl.Collator('mn', { numeric: true });

const pagesOf = async (orgId: string, filter?: string) =>
  (
    await allPages((cursor) =>
      catalogOf(orgId).list({ filter, limit: 100, cursor }).catch(passCoreError('products')),
    )
  ).map(slim);

/**
 * The products of a copy with what changed since put in, or undefined when one left the catalog
 * and it must be read whole. Core compares days, so the day before is asked for too.
 */
const caughtUp = async (orgId: string, { products, askedAt }: Read) => {
  const since = new Date(askedAt - DAY_MS).toISOString().slice(0, 10);

  const changed = await pagesOf(
    orgId,
    JSON.stringify({
      match: 'all',
      rules: [{ path: 'subject.updatedAt', op: 'gte', value: since }],
    }),
  );

  const { totalCount } = await catalogOf(orgId).list({ limit: 1 }).catch(passCoreError('products'));
  const byId = new Map(products.map((product) => [product.id, product]));

  for (const product of changed) byId.set(product.id, product);

  return byId.size === totalCount ? [...byId.values()] : undefined;
};

const readCatalog = async (orgId: string, before: Read | undefined): Promise<Read> => {
  const askedAt = Date.now();

  const [products, { data }] = await Promise.all([
    (before ? caughtUp(orgId, before) : Promise.resolve(undefined)).then(
      (found) => found ?? pagesOf(orgId),
    ),
    core.forOrg(orgId).productCategories.list().catch(passCoreError('product categories')),
  ]);

  const categories = data.map(({ id, code, name, parentId }) => ({ id, code, name, parentId }));

  const stamp = createHash('md5')
    .update(
      products
        .map((product) => `${product.id}@${product.updatedAt}`)
        .toSorted()
        .join('|'),
    )
    .update(JSON.stringify(categories))
    .digest('hex');

  const same = before?.stamp === stamp;

  return {
    products: same
      ? before.products
      : products.toSorted(
          (one, other) => byName.compare(one.name, other.name) || one.id.localeCompare(other.id),
        ),
    categories,
    stamp,
    askedAt,
    tookMs: Date.now() - askedAt,
  };
};

/** Lets go of the catalogs unread the longest while more than `KEEP_MAX` products are kept. */
const makeRoom = (orgId: string) => {
  let products = [...kept.values()].reduce((sum, one) => sum + (one.read?.products.length ?? 0), 0);

  for (const [other, { read }] of kept) {
    if (products <= KEEP_MAX) return;

    if (other !== orgId && read) {
      products -= read.products.length;
      kept.delete(other);
    }
  }
};

/** The organisation's place among the copies, the last read at the end. */
const placeOf = (orgId: string) => {
  const place = kept.get(orgId) ?? { changes: 0, readAt: 0 };

  kept.delete(orgId);
  kept.set(orgId, place);

  return place;
};

/** The organisation's active catalog, at most seconds behind core. */
export const catalogCopy = async (orgId: string): Promise<CatalogCopy> => {
  const place = placeOf(orgId);
  const { read, asking, changes } = place;

  if (
    read &&
    place.readAt === changes &&
    Date.now() - read.askedAt < Math.max(FRESH_MS, read.tookMs * REST)
  )
    return read;

  if (asking) {
    if (asking.changes === changes) return asking.answer;

    // It began before retail's own change: ask again once it is done.
    await asking.answer.catch(() => undefined);

    return catalogCopy(orgId);
  }

  const answer = readCatalog(orgId, read);

  place.asking = { changes, answer };

  try {
    place.read = await answer;
    place.readAt = changes;
    makeRoom(orgId);

    return place.read;
  } finally {
    place.asking = undefined;
  }
};

/** Retail changed the catalog in core: the next read asks core for it at once. */
export const catalogChanged = (orgId: string) => {
  const place = kept.get(orgId);

  if (place) place.changes += 1;
};

/** A category and every one under it. */
const within = (categories: Category[], categoryId: string) => {
  const childrenOf = Map.groupBy(categories, (category) => category.parentId);
  const ids = new Set([categoryId]);

  for (const id of ids) for (const child of childrenOf.get(id) ?? []) ids.add(child.id);

  return ids;
};

/** Whether a product's name or code has every word searched, or one of its barcodes is it. */
const matching = (search: string) => {
  const barcode = search.trim();
  const words = barcode.toLocaleLowerCase('mn').split(/\s+/u);

  return (product: CatalogProduct) => {
    const text = [product.name, product.shortName, product.code].join(' ').toLocaleLowerCase('mn');

    return product.barcodes.includes(barcode) || words.every((word) => text.includes(word));
  };
};

export interface ProductFilter {
  search?: string | undefined;
  /** That category and those under it. */
  categoryId?: string | undefined;
}

/** The active products retail uses, by name: all of them, matching a search, or in a category. */
export const listProducts = async (orgId: string, { search, categoryId }: ProductFilter = {}) => {
  const { products, categories } = await catalogCopy(orgId);
  const inside = categoryId ? within(categories, categoryId) : undefined;
  const matches = search?.trim() ? matching(search) : undefined;

  return products.filter(
    (product) =>
      (!inside || (product.categoryId !== null && inside.has(product.categoryId))) &&
      (!matches || matches(product)),
  );
};

/**
 * What a list calls these products and counts them in: name, code, unit and box. They come from
 * the copy, one that left the catalog from core.
 */
export const namedProducts = async (orgId: string, ids: Iterable<string>) => {
  const wanted = new Set(ids);
  const { products } = await catalogCopy(orgId);
  const known = products.filter((product) => wanted.delete(product.id));
  const gone = wanted.size > 0 ? [...(await lookupProducts(orgId, wanted)).values()] : [];

  return new Map(
    [...known, ...gone].map((product) => {
      const { name, code, unit, packSize } = lineProduct(product);

      return [product.id, { name, code, unit, packSize }];
    }),
  );
};
