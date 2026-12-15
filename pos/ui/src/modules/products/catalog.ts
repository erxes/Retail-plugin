import type { Config, Product } from '@/lib/types';

type Category = Config['categories'][number];

/** The products the POS sells. */
export const menuOf = (config: Config): Product[] => config.products;

/** The category and every one under it. */
const withDescendants = (categories: Category[], id: string) => {
  const ids = new Set([id]);
  let grew = true;

  while (grew) {
    grew = false;

    for (const category of categories) {
      if (category.parentId && ids.has(category.parentId) && !ids.has(category.id)) {
        ids.add(category.id);
        grew = true;
      }
    }
  }

  return ids;
};

/** The menu's products in a category (and under it) matching a search by name, code or barcode. */
export const filterProducts = (config: Config, categoryId: string | null, search: string) => {
  const inCategory = categoryId ? withDescendants(config.categories, categoryId) : null;
  const term = search.trim().toLowerCase();

  return menuOf(config).filter(
    (product) =>
      (!inCategory || (product.categoryId !== null && inCategory.has(product.categoryId))) &&
      (!term ||
        product.name.toLowerCase().includes(term) ||
        product.code.toLowerCase().includes(term) ||
        product.barcode === term),
  );
};

/** Categories as a tree, depth first, with how deep each sits. */
export const categoryTree = (categories: Category[]) => {
  const ids = new Set(categories.map((category) => category.id));
  const out: { category: Category; depth: number; hasChildren: boolean }[] = [];

  const walk = (parentId: string | null, depth: number) => {
    for (const category of categories.filter((one) =>
      parentId ? one.parentId === parentId : !one.parentId || !ids.has(one.parentId),
    )) {
      const hasChildren = categories.some((one) => one.parentId === category.id);

      out.push({ category, depth, hasChildren });
      walk(category.id, depth + 1);
    }
  };

  walk(null, 0);

  return out;
};
