import { IconPackageOff } from '@tabler/icons-react';
import { Empty, ScrollArea } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { cartAtom } from '@/store/cart.store';
import { ProductItem } from './ProductItem';
import { useShownProducts } from './useShownProducts';

const useInCart = () => {
  const cart = useAtomValue(cartAtom);
  const counts = new Map<string, number>();

  for (const item of cart)
    counts.set(item.productId, (counts.get(item.productId) ?? 0) + item.quantity);

  return counts;
};

export const Products = () => {
  const { products, remainders } = useShownProducts();
  const inCart = useInCart();
  const keptOf = (id: string) => (remainders.shown ? remainders.byProduct.get(id) : undefined);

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

  return (
    <ScrollArea className="min-w-0 flex-1" fitWidth>
      <div className="grid grid-cols-2 gap-3 p-px pb-3 @md:grid-cols-3 @2xl:grid-cols-4 @3xl:grid-cols-5 @5xl:grid-cols-6 @6xl:grid-cols-7">
        {products.map((product) => (
          <ProductItem
            key={product.id}
            product={product}
            inCart={inCart.get(product.id) ?? 0}
            kept={keptOf(product.id)}
          />
        ))}
      </div>
    </ScrollArea>
  );
};
