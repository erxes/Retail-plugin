import { useAtomValue } from 'jotai';
import { useConfig } from '@/hooks/useConfig';
import { useRemainders } from '@/hooks/useRemainders';
import { activeCategoryAtom, searchAtom, toggleRemainderAtom } from '@/store/ui.store';
import { filterProducts } from './catalog';

/** The products of the category and search picked, the ones the store has first. */
export const useShownProducts = () => {
  const { config } = useConfig();
  const category = useAtomValue(activeCategoryAtom);
  const search = useAtomValue(searchAtom);
  const onlyInStock = useAtomValue(toggleRemainderAtom);
  const { shown, leftOf } = useRemainders();

  // Until the hub knows the stock every product may be there.
  const isThere = (id: string) => (leftOf(id) ?? 1) > 0;
  const found = filterProducts(config, category, search);
  const there = found.filter((product) => isThere(product.id));

  return {
    products: onlyInStock ? there : [...there, ...found.filter((product) => !isThere(product.id))],
    /** What changes the list: a new one starts from its top. */
    listKey: `${category ?? ''}/${search}/${onlyInStock}`,
    shown,
    leftOf,
  };
};

export const useActiveCategoryName = () => {
  const { config } = useConfig();
  const category = useAtomValue(activeCategoryAtom);

  return config.categories.find((one) => one.id === category)?.name;
};
