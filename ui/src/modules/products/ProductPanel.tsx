import { IconBuildingWarehouse } from '@tabler/icons-react';
import {
  Badge,
  PanelField,
  PanelSection,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { RecordTitle } from '~/components/RecordTitle.tsx';
import { PanelActions, useRecordActions } from '~/components/PanelActions.tsx';
import { useCan } from '~/components/useCan.ts';
import { ProductForm } from './ProductForm.tsx';
import { type Product, useProduct, useProductWhere } from './useProducts.ts';
import { useProductSteps } from './useProductSteps.ts';
import { LoadError, NotLoaded } from '~/components/LoadError.tsx';

export const ProductNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <ProductForm onSaved={(product) => onCreated(product.id)} onCancel={onCancel} />
);

export const ProductTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const product = useProduct(contentId);

  if (product.isPending) return <Skeleton className="h-4 w-32" />;

  if (!product.data) return product.error ? <NotLoaded /> : <span className="truncate" />;

  return (
    <RecordTitle name={product.data.name}>
      <span className="text-muted-foreground">{product.data.code}</span>
      {product.data.status === 'archived' && (
        <Badge variant="secondary">{t('archived', 'Archived')}</Badge>
      )}
    </RecordTitle>
  );
};

const RecordSection = ({ product }: { product: Product }) => {
  const { t } = useTranslation('retail');
  const { dateTime } = useFormat();

  return (
    <PanelSection title={t('record', 'Record')}>
      <PanelField label={t('created', 'Created')}>
        <span className="px-2 text-xs">{dateTime(product.createdAt)}</span>
      </PanelField>
      <PanelField label={t('updated', 'Updated')}>
        <span className="px-2 text-xs">{dateTime(product.updatedAt)}</span>
      </PanelField>
    </PanelSection>
  );
};

/** Where the product is picked in each warehouse: its gate, or the warehouse's general list. */
const WhereSection = ({ productId }: { productId: string }) => {
  const { t } = useTranslation('retail');
  const items = useProductWhere(productId).data?.items ?? [];

  if (!items.length) return null;

  return (
    <PanelSection title={t('picked-at', 'Picked at')}>
      {items.map((item) => (
        <PanelField
          key={item.warehouseBranchId}
          label={item.warehouseName}
          icon={IconBuildingWarehouse}
        >
          <span className="px-2 text-xs">{item.gateName ?? t('general-list', 'General list')}</span>
        </PanelField>
      ))}
    </PanelSection>
  );
};

export const ProductDetail = ({ contentId }: TRecordSlotProps) => {
  const product = useProduct(contentId);

  if (product.isPending) return <Spinner area="lg" />;

  if (product.isError) return <LoadError error={product.error} className="p-3" />;

  return (
    <ProductForm
      key={product.data.updatedAt.toISOString()}
      product={product.data}
      before={
        <>
          <RecordSection product={product.data} />
          <WhereSection productId={product.data.id} />
        </>
      }
    />
  );
};

export const ProductActions = ({ contentId }: TRecordSlotProps) => {
  const product = useProduct(contentId).data;
  const steps = useProductSteps();
  const { archive, remove } = useRecordActions();
  const archived = product?.status === 'archived';

  if (!useCan()(PERMISSIONS.productManage)) return null;

  return (
    <PanelActions
      actions={[
        archive(
          archived,
          () => (archived ? steps.restore(contentId) : steps.archive(contentId)),
          steps.pending || !product,
        ),
        remove(() => steps.remove(contentId), steps.pending),
      ]}
    />
  );
};
