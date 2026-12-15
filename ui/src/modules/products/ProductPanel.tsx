import { IconArchive, IconArchiveOff, IconTrash } from '@tabler/icons-react';
import {
  Badge,
  Button,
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
import { useCan } from '~/components/useCan.ts';
import { ProductForm } from './ProductForm.tsx';
import { type Product, useProduct } from './useProducts.ts';
import { useProductSteps } from './useProductSteps.ts';

export const ProductNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <ProductForm onSaved={(product) => onCreated(product.id)} onCancel={onCancel} />
);

export const ProductTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const product = useProduct(contentId);

  if (product.isPending) return <Skeleton className="h-4 w-32" />;

  if (!product.data) return <span className="truncate">{product.error?.message}</span>;

  return (
    <span className="flex min-w-0 items-center gap-2 truncate">
      <span className="truncate">{product.data.name}</span>
      <span className="text-muted-foreground">{product.data.code}</span>
      {product.data.status === 'archived' && (
        <Badge variant="secondary">{t('archived', 'Archived')}</Badge>
      )}
    </span>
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

export const ProductDetail = ({ contentId }: TRecordSlotProps) => {
  const product = useProduct(contentId);

  if (product.isPending) return <Spinner area="lg" />;

  if (product.isError)
    return (
      <p role="alert" className="p-3 text-xs text-destructive">
        {product.error.message}
      </p>
    );

  return (
    <ProductForm
      key={product.data.updatedAt.toISOString()}
      product={product.data}
      before={<RecordSection product={product.data} />}
    />
  );
};

export const ProductActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const product = useProduct(contentId);
  const steps = useProductSteps();
  const archived = product.data?.status === 'archived';
  const canManage = useCan()(PERMISSIONS.productManage);

  if (!canManage) return null;

  return (
    <>
      <Button
        size="icon"
        variant="ghost"
        aria-label={archived ? t('restore', 'Bring back') : t('archive', 'Archive')}
        disabled={steps.pending || !product.data}
        onClick={() => (archived ? steps.restore(contentId) : steps.archive(contentId))}
      >
        {archived ? <IconArchiveOff /> : <IconArchive />}
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={t('delete', 'Delete')}
        disabled={steps.pending}
        onClick={() => steps.remove(contentId)}
      >
        <IconTrash />
      </Button>
    </>
  );
};
