import { IconPackage } from '@tabler/icons-react';
import { Breadcrumb } from 'erxes-ui';
import { InitialCategories } from './InitialCategories';
import { ProductCategories } from './ProductCategories';
import { Products } from './Products';
import { Search } from './Search';
import { ToggleRemainder } from './ToggleRemainder';
import { useActiveCategoryName } from './useShownProducts';

const ProductsTrail = () => {
  const categoryName = useActiveCategoryName();

  return (
    // A handheld has no room for it beside the search.
    <Breadcrumb className="min-w-0 max-sm:hidden">
      <Breadcrumb.List className="flex-nowrap">
        <Breadcrumb.Item className="flex-none">
          <IconPackage className="size-4 text-muted-foreground" aria-hidden />
          {categoryName ? (
            <span className="font-medium">Бараа</span>
          ) : (
            <Breadcrumb.Page>Бараа</Breadcrumb.Page>
          )}
        </Breadcrumb.Item>
        {categoryName && (
          <>
            <Breadcrumb.Separator />
            <Breadcrumb.Item className="min-w-0">
              <Breadcrumb.Page className="truncate">{categoryName}</Breadcrumb.Page>
            </Breadcrumb.Item>
          </>
        )}
      </Breadcrumb.List>
    </Breadcrumb>
  );
};

export const ProductsContainer = () => (
  <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex h-10 shrink-0 items-center justify-between gap-3 border-b bg-background px-3">
        <ProductsTrail />
        <Search />
      </header>
      <div className="flex min-w-0 flex-none items-center gap-1 overflow-x-auto border-b bg-background px-3 py-1 scrollbar-hide">
        <ProductCategories />
        <InitialCategories />
        <ToggleRemainder />
      </div>
      <div className="@container relative flex min-h-0 flex-1 overflow-hidden bg-sidebar px-3 pt-3">
        <Products />
      </div>
    </div>
  </div>
);
