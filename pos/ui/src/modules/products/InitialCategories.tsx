import { ToggleGroup } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useConfig } from '@/hooks/useConfig';
import { activeCategoryAtom } from '@/store/ui.store';

export const InitialCategories = () => {
  const { config } = useConfig();
  const [activeCat, setActiveCat] = useAtom(activeCategoryAtom);

  const categories = config.pos.initialCategoryIds.flatMap((id) =>
    config.categories.filter((category) => category.id === id),
  );

  if (!categories.length) return null;

  return (
    <ToggleGroup
      aria-label="Ангилал"
      className="min-w-0 flex-auto justify-start overflow-x-auto overflow-y-hidden scrollbar-hide"
      value={activeCat ? [activeCat] : []}
      onValueChange={(picked) => setActiveCat(picked[0] ?? null)}
    >
      {categories.map((category) => (
        <ToggleGroup.Item key={category.id} value={category.id} className="flex-none">
          {category.name}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup>
  );
};
