import { IconMenu2 } from '@tabler/icons-react';
import { Badge, Button, Sheet } from 'erxes-ui';
import { useState } from 'react';
import { CategoriesSheet } from './CategoriesSheet';
import { useActiveCategoryName, useShownProducts } from './useShownProducts';

const ProductCount = () => {
  const { products } = useShownProducts();

  if (!products.length) return null;

  return (
    <Badge variant="muted" size="sm" className="tabular-nums">
      {products.length}
    </Badge>
  );
};

export const ProductCategories = () => {
  const categoryName = useActiveCategoryName();
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Sheet.Trigger render={<Button variant="outline" className="flex-none" />}>
        <IconMenu2 aria-hidden />
        {categoryName ?? 'Ангилал'}
        <ProductCount />
      </Sheet.Trigger>
      <Sheet.View side="left">
        {open && <CategoriesSheet onClose={() => setOpen(false)} />}
      </Sheet.View>
    </Sheet>
  );
};
