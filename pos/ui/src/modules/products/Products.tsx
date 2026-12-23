import { IconPackageOff } from '@tabler/icons-react';
import { Empty, ScrollArea, useLoadOnScroll } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { useState } from 'react';
import { useConfig } from '@/hooks/useConfig';
import { useAddToCart } from '@/hooks/useStock';
import { cartAtom } from '@/store/cart.store';
import { ProductItem } from './ProductItem';
import { useShownProducts } from './useShownProducts';

/** Cards drawn at once: a store's catalog has thousands, and the till's PC is no fast one. */
const PAGE = 60;

const useInCart = () => {
  const cart = useAtomValue(cartAtom);
  const counts = new Map<string, number>();

  for (const item of cart)
    counts.set(item.productId, (counts.get(item.productId) ?? 0) + item.quantity);

  return counts;
};

const ProductGrid = ({
  products,
  shown,
  leftOf,
}: Pick<ReturnType<typeof useShownProducts>, 'products' | 'shown' | 'leftOf'>) => {
  const { config } = useConfig();
  const addToCart = useAddToCart();
  const inCart = useInCart();
  const [drawn, setDrawn] = useState(PAGE);

  const end = useLoadOnScroll({
    hasNextPage: drawn < products.length,
    isFetchingNextPage: false,
    fetchNextPage: () => setDrawn(drawn + PAGE),
  });

  return (
    <ScrollArea className="min-w-0 flex-1" fitWidth>
      <div className="grid grid-cols-2 gap-3 p-px pb-3 @md:grid-cols-3 @2xl:grid-cols-4 @3xl:grid-cols-5 @5xl:grid-cols-6 @6xl:grid-cols-7">
        {products.slice(0, drawn).map((product) => {
          const left = leftOf(product.id);
          const held = inCart.get(product.id) ?? 0;

          return (
            <ProductItem
              key={product.id}
              product={product}
              inCart={held}
              left={shown ? left : undefined}
              // The stock has no more of it than the cart already holds.
              soldOut={config.pos.checkRemainder && left !== undefined && held >= left}
              onAdd={addToCart}
            />
          );
        })}
      </div>
      <div ref={end} />
    </ScrollArea>
  );
};

export const Products = () => {
  const { products, listKey, shown, leftOf } = useShownProducts();

  if (!products.length)
    return (
      <Empty>
        <Empty.Header>
          <Empty.Media variant="icon">
            <IconPackageOff />
          </Empty.Media>
          <Empty.Title>Бараа олдсонгүй</Empty.Title>
          <Empty.Description>Өөр нэрээр хайх эсвэл ангиллаа солиод үзнэ үү.</Empty.Description>
        </Empty.Header>
      </Empty>
    );

  return <ProductGrid key={listKey} products={products} shown={shown} leftOf={leftOf} />;
};
