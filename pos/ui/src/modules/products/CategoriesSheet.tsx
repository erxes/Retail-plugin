import { IconChevronRight, IconFolder, IconLayoutGrid } from '@tabler/icons-react';
import { Button, Empty, Separator, Sheet, cn } from 'erxes-ui';
import { atom, useAtom } from 'jotai';
import { useConfig } from '@/hooks/useConfig';
import { activeCategoryAtom } from '@/store/ui.store';
import { categoryTree } from './catalog';

const hiddenParentsAtom = atom<string[] | null>(null);

const FOLDED_DEPTH = 2;

type Row = ReturnType<typeof categoryTree>[number];

const CategoryRow = ({
  row: { category, depth, hasChildren },
  active,
  folded,
  onFold,
  onChoose,
}: {
  row: Row;
  active: boolean;
  folded: boolean;
  onFold: () => void;
  onChoose: () => void;
}) => {
  const indent: Record<`--${string}`, string> = { '--indent': `${depth}rem` };

  return (
    <div className="flex animate-appear items-center gap-1 pl-(--indent)" style={indent}>
      {hasChildren ? (
        <Button
          variant="ghost"
          tone="muted"
          size="icon"
          className="flex-none"
          aria-label={folded ? 'Дэлгэх' : 'Хураах'}
          aria-expanded={!folded}
          onClick={onFold}
        >
          <IconChevronRight className={cn('transition-transform', !folded && 'rotate-90')} />
        </Button>
      ) : (
        <span className="w-7 flex-none" />
      )}
      <Button
        variant="ghost"
        tone="muted"
        aria-pressed={active}
        className="h-9 min-w-0 flex-auto justify-start"
        onClick={onChoose}
      >
        <span className="truncate">{category.name}</span>
      </Button>
    </div>
  );
};

const CategoryList = ({ onClose }: { onClose: () => void }) => {
  const { config } = useConfig();
  const [activeCat, setActiveCat] = useAtom(activeCategoryAtom);
  const [stored, setHiddenParents] = useAtom(hiddenParentsAtom);
  const tree = categoryTree(config.categories);
  const parents = new Map(config.categories.map((category) => [category.id, category.parentId]));

  const hiddenParents =
    stored ??
    tree
      .filter(({ depth, hasChildren }) => depth === FOLDED_DEPTH && hasChildren)
      .map(({ category }) => category.id);

  const isHidden = (id: string) => {
    for (let parent = parents.get(id); parent; parent = parents.get(parent)) {
      if (hiddenParents.includes(parent)) return true;
    }

    return false;
  };

  const fold = (id: string) =>
    setHiddenParents(
      hiddenParents.includes(id)
        ? hiddenParents.filter((one) => one !== id)
        : [...hiddenParents, id],
    );

  if (!tree.length)
    return (
      <Empty size="sm">
        <Empty.Header>
          <Empty.Media variant="icon">
            <IconFolder />
          </Empty.Media>
          <Empty.Title>Ангилал бүртгэгдээгүй байна</Empty.Title>
        </Empty.Header>
      </Empty>
    );

  return tree
    .filter((row) => !isHidden(row.category.id))
    .map((row) => (
      <CategoryRow
        key={row.category.id}
        row={row}
        active={activeCat === row.category.id}
        folded={hiddenParents.includes(row.category.id)}
        onFold={() => fold(row.category.id)}
        onChoose={() => {
          setActiveCat(activeCat === row.category.id ? null : row.category.id);
          onClose();
        }}
      />
    ));
};

export const CategoriesSheet = ({ onClose }: { onClose: () => void }) => {
  const [activeCat, setActiveCat] = useAtom(activeCategoryAtom);

  return (
    <>
      <Sheet.Header>
        <Sheet.Title>Ангилал</Sheet.Title>
        <Sheet.Close />
      </Sheet.Header>
      <Sheet.Content>
        <div className="flex flex-col gap-0.5">
          <Button
            variant="ghost"
            tone="muted"
            aria-pressed={!activeCat}
            className="h-9 w-full justify-start"
            onClick={() => {
              setActiveCat(null);
              onClose();
            }}
          >
            <IconLayoutGrid aria-hidden />
            Бүх бараа
          </Button>
          <Separator className="my-1.5" />
          <CategoryList onClose={onClose} />
        </div>
      </Sheet.Content>
    </>
  );
};
