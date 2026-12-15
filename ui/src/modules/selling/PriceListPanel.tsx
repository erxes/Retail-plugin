import { IconArchive, IconArchiveOff, IconTrash } from '@tabler/icons-react';
import {
  Badge,
  Button,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { PriceListForm } from './PriceListForm.tsx';
import { usePriceList } from './useOrders.ts';
import { useSellingSteps } from './useSellingSteps.ts';

export const PriceListNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <PriceListForm onSaved={(list) => onCreated(list.id)} onCancel={onCancel} />
);

export const PriceListTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const list = usePriceList(contentId);

  if (list.isPending) return <Skeleton className="h-4 w-32" />;

  if (!list.data) return <span className="truncate">{list.error?.message}</span>;

  return (
    <span className="flex min-w-0 items-center gap-2 truncate">
      <span className="truncate">{list.data.name}</span>
      {list.data.status === 'archived' && (
        <Badge variant="secondary">{t('archived', 'Archived')}</Badge>
      )}
    </span>
  );
};

export const PriceListDetail = ({ contentId }: TRecordSlotProps) => {
  const list = usePriceList(contentId);

  if (list.isPending) return <Spinner area="lg" />;

  if (list.isError)
    return (
      <p role="alert" className="p-3 text-xs text-destructive">
        {list.error.message}
      </p>
    );

  return <PriceListForm key={list.data.updatedAt.toISOString()} list={list.data} />;
};

export const PriceListActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const list = usePriceList(contentId);
  const steps = useSellingSteps();
  const archived = list.data?.status === 'archived';
  const canManage = useCan()(PERMISSIONS.priceManage);

  if (!canManage) return null;

  return (
    <>
      <Button
        size="icon"
        variant="ghost"
        aria-label={archived ? t('restore', 'Bring back') : t('archive', 'Archive')}
        disabled={steps.pending || !list.data}
        onClick={() => (archived ? steps.restoreList(contentId) : steps.archiveList(contentId))}
      >
        {archived ? <IconArchiveOff /> : <IconArchive />}
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={t('delete', 'Delete')}
        disabled={steps.pending}
        onClick={() => steps.removeList(contentId)}
      >
        <IconTrash />
      </Button>
    </>
  );
};
