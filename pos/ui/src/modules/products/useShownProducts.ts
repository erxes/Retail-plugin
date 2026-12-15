import { useAtomValue } from 'jotai';
import { useConfig } from '@/hooks/useConfig';
import { useRemainders } from '@/hooks/useRemainders';
import { activeCategoryAtom, searchAtom, toggleRemainderAtom } from '@/store/ui.store';
import { filterProducts } from './catalog';

export const useShownProducts = () => {
  const { config } = useConfig();
  const category = useAtomValue(activeCategoryAtom);
  const search = useAtomValue(searchAtom);
  const onlyInStock = useAtomValue(toggleRemainderAtom);
  const remainders = useRemainders();

  const products = filterProducts(config, category, search).filter(
    (product) => !onlyInStock || (remainders.byProduct.get(product.id)?.remainder ?? 0) > 0,
  );

  return { products, remainders };
};

export const useActiveCategoryName = () => {
  const { config } = useConfig();
  const category = useAtomValue(activeCategoryAtom);

  return config.categories.find((one) => one.id === category)?.name;
};
