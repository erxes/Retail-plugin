import type { ClientConfig, TillProduct } from '@retail/api/pos-client';

const byConfig = new WeakMap<ClientConfig, Map<string, TillProduct>>();

/** Every product the POS sells, by id, worked out once for a config. */
export const productsById = (config: ClientConfig) => {
  const known = byConfig.get(config);

  if (known) return known;

  const products = new Map(config.products.map((product) => [product.id, product]));

  byConfig.set(config, products);

  return products;
};

/** The product's category and its ancestors, nearest first. */
export const categoryChain = (config: ClientConfig, categoryId: string | null) => {
  const parents = new Map(config.categories.map((category) => [category.id, category.parentId]));
  const chain: string[] = [];

  for (let id = categoryId; id && !chain.includes(id); id = parents.get(id) ?? null) {
    chain.push(id);
  }

  return chain;
};
