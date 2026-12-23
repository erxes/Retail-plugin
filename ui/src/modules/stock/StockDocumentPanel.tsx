import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import {
  IconBuildingStore,
  IconArrowBackUp,
  IconCalendar,
  IconCategory,
  IconCheck,
  IconCircleDot,
  IconNote,
  IconTruckLoading,
  IconUser,
} from '@tabler/icons-react';
import {
  BranchesInline,
  CompaniesInline,
  MemberInline,
  PanelField,
  PanelSection,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
  useRecordPanel,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PanelActions, useRecordActions } from '~/components/PanelActions.tsx';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { ProductName, useProductsNamed } from '~/components/products.tsx';
import { useQuantityText } from '~/components/quantity.tsx';
import { DocumentForm } from './DocumentForm.tsx';
import { KIND_INFO } from './kinds.ts';
import { StatusBadge } from './StockDocumentsPage.tsx';
import { useDocumentSteps } from './useDocumentSteps.ts';
import { type StockDocument, useStockDocument } from './useStockDocuments.ts';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { LoadError, NotLoaded } from '~/components/LoadError.tsx';

export const StockDocumentNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <DocumentForm onSaved={(document) => onCreated(document.id)} onCancel={onCancel} />
);

export const StockDocumentTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const document = useStockDocument(contentId);

  if (document.isPending) return <Skeleton className="h-4 w-32" />;

  if (!document.data) return document.error ? <NotLoaded /> : <span className="truncate" />;

  const { key, label } = KIND_INFO[document.data.kind];

  return (
    <span className="truncate">
      {t(key, label)} {document.data.number}
    </span>
  );
};

const PostedLines = ({ document }: { document: StockDocument }) => {
  const { t } = useTranslation('retail');
  const { date } = useFormat();
  const quantityText = useQuantityText();
  const { byId, loading } = useProductsNamed(document.lines.map((line) => line.productId));

  return (
    <PanelSection title={t('products', 'Products')}>
      <ul className="flex flex-col divide-y text-xs">
        {document.lines.map((line) => {
          const product = byId.get(line.productId);
          const counted = product ?? { unit: 'pcs', packSize: null };

          return (
            <li key={line.id} className="flex items-start gap-3 py-2">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <ProductName name={product?.name} code={product?.code} loading={loading} />
                {line.lotNumber && (
                  <span className="text-muted-foreground">
                    {line.lotNumber}
                    {line.expiresAt && ` · ${date(line.expiresAt)}`}
                  </span>
                )}
                {line.systemQuantity !== null && (
                  <span className="text-muted-foreground tabular-nums">
                    {t('system', 'System')} {quantityText(line.systemQuantity, counted)}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-right font-medium tabular-nums">
                {quantityText(line.quantity, counted)}
              </span>
            </li>
          );
        })}
      </ul>
    </PanelSection>
  );
};

const ReadOnlyDetail = ({ document }: { document: StockDocument }) => {
  const { t } = useTranslation('retail');
  const { dateTime, date } = useFormat();
  const { key, label } = KIND_INFO[document.kind];

  return (
    <DetailScroll>
      <PanelSection title={t('document', 'Document')}>
        <PanelField icon={IconCategory} label={t('kind', 'Kind')}>
          <span className="px-2 text-xs">{t(key, label)}</span>
        </PanelField>
        <PanelField icon={IconCircleDot} label={t('status', 'Status')}>
          <span className="px-2">
            <StatusBadge status={document.status} />
          </span>
        </PanelField>
        <PanelField icon={IconBuildingStore} label={t('branch', 'Branch')}>
          <span className="px-2 text-xs">
            <BranchesInline
              units={unitQueries}
              branchIds={[document.branchId, document.toBranchId ?? ''].filter(Boolean)}
            />
          </span>
        </PanelField>
        {document.supplierId && (
          <PanelField icon={IconTruckLoading} label={t('supplier', 'Supplier')}>
            <span className="px-2 text-xs">
              <CompaniesInline companyIds={[document.supplierId]} contacts={contactSearchQueries} />
            </span>
          </PanelField>
        )}
        <PanelField icon={IconCalendar} label={t('date', 'Date')}>
          <span className="px-2 text-xs">{date(document.documentDate)}</span>
        </PanelField>
        {document.postedBy && (
          <PanelField icon={IconUser} label={t('posted-by', 'Posted by')}>
            <span className="flex items-center gap-2 px-2 text-xs">
              <MemberInline memberId={document.postedBy} members={memberQueries} />
              {document.postedAt && dateTime(document.postedAt)}
            </span>
          </PanelField>
        )}
        {document.note && (
          <PanelField icon={IconNote} label={t('note', 'Note')}>
            <span className="px-2 text-xs">{document.note}</span>
          </PanelField>
        )}
      </PanelSection>
      <PostedLines document={document} />
    </DetailScroll>
  );
};

export const StockDocumentDetail = ({ contentId }: TRecordSlotProps) => {
  const document = useStockDocument(contentId);
  const manages = useCan()(PERMISSIONS.stockManage);

  if (document.isPending) return <Spinner area="lg" />;

  if (document.isError) return <LoadError error={document.error} className="p-3" />;

  if (document.data.status === 'posted' || !manages)
    return <ReadOnlyDetail document={document.data} />;

  return <DocumentForm key={document.data.updatedAt.toISOString()} document={document.data} />;
};

export const StockDocumentActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const document = useStockDocument(contentId).data;
  const steps = useDocumentSteps();
  const panel = useRecordPanel();
  const { remove } = useRecordActions();
  const can = useCan();
  const posts = can(PERMISSIONS.stockPost);
  const manages = can(PERMISSIONS.stockManage);
  const draft = document?.status === 'draft';

  return (
    <PanelActions
      actions={[
        // Who edits the draft posts it from the form, with what is typed there.
        draft &&
          posts &&
          !manages && {
            value: 'post',
            label: t('post', 'Post'),
            icon: IconCheck,
            tone: 'next',
            disabled: steps.pending,
            onSelect: () => steps.post(contentId),
          },
        document?.kind === 'receipt' &&
          document.status === 'posted' &&
          posts && {
            value: 'correct',
            label: t('correct', 'Set right'),
            icon: IconArrowBackUp,
            onSelect: () => panel?.setTab('correct'),
          },
        draft && manages && remove(() => steps.remove(contentId), steps.pending),
      ]}
    />
  );
};
