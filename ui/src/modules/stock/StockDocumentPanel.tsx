import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import { productQueries } from '@/products/productQueries.ts';
import {
  IconBuildingStore,
  IconCalendar,
  IconCategory,
  IconCheck,
  IconCircleDot,
  IconNote,
  IconTrash,
  IconUser,
} from '@tabler/icons-react';
import {
  BranchesInline,
  Button,
  MemberInline,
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
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { DocumentForm } from './DocumentForm.tsx';
import { KIND_INFO } from './kinds.ts';
import { StatusBadge } from './StockDocumentsPage.tsx';
import { useDocumentSteps } from './useDocumentSteps.ts';
import { type StockDocument, useStockDocument } from './useStockDocuments.ts';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';

export const StockDocumentNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <DocumentForm onSaved={(document) => onCreated(document.id)} onCancel={onCancel} />
);

export const StockDocumentTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const document = useStockDocument(contentId);

  if (document.isPending) return <Skeleton className="h-4 w-32" />;

  if (!document.data) return <span className="truncate">{document.error?.message}</span>;

  const { key, label } = KIND_INFO[document.data.kind];

  return (
    <span className="truncate">
      {t(key, label)} {document.data.number}
    </span>
  );
};

const PostedLines = ({ document }: { document: StockDocument }) => {
  const { t } = useTranslation('retail');
  const { number, date } = useFormat();

  return (
    <PanelSection title={t('products', 'Products')}>
      <ul className="flex flex-col divide-y text-xs">
        {document.lines.map((line) => (
          <li key={line.id} className="flex items-center gap-3 py-2">
            <ProductsInline
              productIds={[line.productId]}
              productQueries={productQueries}
              className="min-w-0 flex-1"
            />
            {line.lotNumber && (
              <span className="text-muted-foreground">
                {line.lotNumber}
                {line.expiresAt && ` · ${date(line.expiresAt)}`}
              </span>
            )}
            {line.systemQuantity !== null && (
              <span className="text-muted-foreground tabular-nums">
                {t('system', 'System')} {number(line.systemQuantity)}
              </span>
            )}
            <span className="w-16 text-right font-medium tabular-nums">
              {number(line.quantity)}
            </span>
          </li>
        ))}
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

  if (document.isError)
    return (
      <p role="alert" className="p-3 text-xs text-destructive">
        {document.error.message}
      </p>
    );

  if (document.data.status === 'posted' || !manages)
    return <ReadOnlyDetail document={document.data} />;

  return <DocumentForm key={document.data.updatedAt.toISOString()} document={document.data} />;
};

export const StockDocumentActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const document = useStockDocument(contentId);
  const steps = useDocumentSteps();
  const can = useCan();

  if (document.data?.status !== 'draft') return null;

  return (
    <>
      {can(PERMISSIONS.stockPost) && (
        <Button size="sm" disabled={steps.pending} onClick={() => steps.post(contentId)}>
          <IconCheck />
          {t('post', 'Post')}
        </Button>
      )}
      {can(PERMISSIONS.stockManage) && (
        <Button
          size="icon"
          variant="ghost"
          aria-label={t('delete', 'Delete')}
          disabled={steps.pending}
          onClick={() => steps.remove(contentId)}
        >
          <IconTrash />
        </Button>
      )}
    </>
  );
};
