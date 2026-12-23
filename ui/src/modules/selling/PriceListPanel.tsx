import { Badge, Skeleton, Spinner, type TRecordDraftProps, type TRecordSlotProps } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { RecordTitle } from '~/components/RecordTitle.tsx';
import { PanelActions, useRecordActions } from '~/components/PanelActions.tsx';
import { useCan } from '~/components/useCan.ts';
import { PriceListForm } from './PriceListForm.tsx';
import { usePriceList } from './useOrders.ts';
import { useSellingSteps } from './useSellingSteps.ts';
import { LoadError, NotLoaded } from '~/components/LoadError.tsx';

export const PriceListNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <PriceListForm onSaved={(list) => onCreated(list.id)} onCancel={onCancel} />
);

export const PriceListTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const list = usePriceList(contentId);

  if (list.isPending) return <Skeleton className="h-4 w-32" />;

  if (!list.data) return list.error ? <NotLoaded /> : <span className="truncate" />;

  return (
    <RecordTitle name={list.data.name}>
      {list.data.status === 'archived' && (
        <Badge variant="secondary">{t('archived', 'Archived')}</Badge>
      )}
    </RecordTitle>
  );
};

export const PriceListDetail = ({ contentId }: TRecordSlotProps) => {
  const list = usePriceList(contentId);

  if (list.isPending) return <Spinner area="lg" />;

  if (list.isError) return <LoadError error={list.error} className="p-3" />;

  return <PriceListForm key={list.data.updatedAt.toISOString()} list={list.data} />;
};

export const PriceListActions = ({ contentId }: TRecordSlotProps) => {
  const list = usePriceList(contentId).data;
  const steps = useSellingSteps();
  const { archive, remove } = useRecordActions();
  const archived = list?.status === 'archived';

  if (!useCan()(PERMISSIONS.priceManage)) return null;

  return (
    <PanelActions
      actions={[
        archive(
          archived,
          () => (archived ? steps.restoreList(contentId) : steps.archiveList(contentId)),
          steps.pending || !list,
        ),
        remove(() => steps.removeList(contentId), steps.pending),
      ]}
    />
  );
};
