import type { ClientConfig, TillProduct } from '@retail/api/pos-client';

/** Every product the POS sells, by id. */
export const productsById = (config: ClientConfig) =>
  new Map<string, TillProduct>(config.products.map((product) => [product.id, product]));

/** The product's category and its ancestors, nearest first. */
export const categoryChain = (config: ClientConfig, categoryId: string | null) => {
  const parents = new Map(config.categories.map((category) => [category.id, category.parentId]));
  const chain: string[] = [];

  for (let id = categoryId; id && !chain.includes(id); id = parents.get(id) ?? null) {
    chain.push(id);
  }

  return chain;
};
