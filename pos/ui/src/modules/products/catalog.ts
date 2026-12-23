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

/** The product sold under a barcode: any of the ones it has. */
export const byBarcode = (config: Config, barcode: string) =>
  menuOf(config).find((product) => product.barcodes.includes(barcode));

/** The menu's products in a category (and under it) whose name or code has every word searched. */
export const filterProducts = (config: Config, categoryId: string | null, search: string) => {
  const inCategory = categoryId ? withDescendants(config.categories, categoryId) : null;
  const barcode = search.trim();
  const words = barcode.toLowerCase().split(/\s+/u);

  return menuOf(config).filter((product) => {
    if (inCategory && (product.categoryId === null || !inCategory.has(product.categoryId)))
      return false;

    if (!barcode || product.barcodes.includes(barcode)) return true;

    const text = `${product.name} ${product.code}`.toLowerCase();

    return words.every((word) => text.includes(word));
  });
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
