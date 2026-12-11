import { unitQueries } from '@erxes/core-contract/client';
import { productQueries } from '@/products/productQueries.ts';
import { IconTrash } from '@tabler/icons-react';
import {
  BranchesInline,
  Button,
  PanelField,
  PanelSection,
  ProductsInline,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { StockLevelForm } from './StockLevelForm.tsx';
import { useLevelSteps } from './useLevelSteps.ts';
import { type StockLevel, useStockLevel } from './useStockLevels.ts';

export const StockLevelNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <StockLevelForm onSaved={(level) => onCreated(level.id)} onCancel={onCancel} />
);

export const StockLevelTitle = ({ contentId }: TRecordSlotProps) => {
  const level = useStockLevel(contentId);

  if (level.isPending) return <Skeleton className="h-4 w-32" />;

  if (!level.data) return <span className="truncate">{level.error?.message}</span>;

  return (
    <span className="flex min-w-0 items-center gap-1 truncate">
      <ProductsInline productIds={[level.data.productId]} productQueries={productQueries} />
      <span className="text-muted-foreground">·</span>
      <BranchesInline units={unitQueries} branchIds={[level.data.branchId]} />
    </span>
  );
};

const StockSection = ({ level }: { level: StockLevel }) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();

  const row = (label: string, value: number) => (
    <PanelField label={label}>
      <span className="px-2 text-xs tabular-nums">{number(value)}</span>
    </PanelField>
  );

  return (
    <PanelSection title={t('stock', 'Stock')}>
      {row(t('on-hand', 'On hand'), level.onHand)}
      {row(t('held', 'Held by orders'), level.reserved)}
      {row(t('free', 'Free'), level.available)}
      {row(t('on-order', 'On order'), level.onOrder)}
      {row(t('to-order', 'To reorder'), level.toOrder)}
    </PanelSection>
  );
};

export const StockLevelDetail = ({ contentId }: TRecordSlotProps) => {
  const level = useStockLevel(contentId);

  if (level.isPending) return <Spinner area="lg" />;

  if (level.isError)
    return (
      <p role="alert" className="p-3 text-xs text-destructive">
        {level.error.message}
      </p>
    );

  return (
    <StockLevelForm
      key={level.data.updatedAt.toISOString()}
      level={level.data}
      before={<StockSection level={level.data} />}
    />
  );
};

export const StockLevelActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const steps = useLevelSteps();

  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={t('delete', 'Delete')}
      disabled={steps.pending}
      onClick={() => steps.remove(contentId)}
    >
      <IconTrash />
    </Button>
  );
};
