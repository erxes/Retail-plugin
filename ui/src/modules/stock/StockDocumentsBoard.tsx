import { unitQueries } from '@erxes/core-contract/client';
import { IconCalendar } from '@tabler/icons-react';
import { Board, BranchesInline, useFormat, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import {
  CARD_DAY,
  CardFact,
  CardFacts,
  CardHead,
  CardLine,
  StatusBoard,
  StatusColumn,
} from '~/components/StatusBoard.tsx';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { KIND_INFO } from './kinds.ts';
import { useDocumentSteps } from './useDocumentSteps.ts';
import { STOCK_DOCUMENT_TYPE, type StockDocument, useStockDocuments } from './useStockDocuments.ts';

export const STOCK_DOCUMENTS_DISPLAY = 'retail-stock-documents';

type Status = StockDocument['status'];

type Row = Omit<StockDocument, 'lines'>;

const COLUMNS: { status: Status; key: string; label: string; color: string }[] = [
  { status: 'draft', key: 'status-draft', label: 'Draft', color: '#64748b' },
  { status: 'posted', key: 'status-posted', label: 'Posted', color: '#22c55e' },
];

const DocumentCard = ({ item: document }: { item: Row }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const { date } = useFormat();
  const { icon: KindIcon, key, label } = KIND_INFO[document.kind];

  return (
    <Board.Card
      id={document.id}
      title={document.number}
      onOpen={() => open({ contentType: STOCK_DOCUMENT_TYPE, contentId: document.id })}
    >
      <CardHead name={document.number} />
      <CardLine muted>
        <BranchesInline
          units={unitQueries}
          branchIds={[document.branchId, document.toBranchId ?? ''].filter(Boolean)}
        />
      </CardLine>
      {document.note && <CardLine muted>{document.note}</CardLine>}
      <CardFacts>
        <CardFact icon={KindIcon}>{t(key, label)}</CardFact>
        <CardFact icon={IconCalendar}>{date(document.documentDate, CARD_DAY)}</CardFact>
      </CardFacts>
    </Board.Card>
  );
};

const DocumentColumn = ({ column }: { column: (typeof COLUMNS)[number] }) => {
  const { t } = useTranslation('retail');

  return (
    <StatusColumn
      id={column.status}
      title={t(column.key, column.label)}
      hint={column.status === 'posted' ? t('hint-post', 'From Draft: posts it') : undefined}
      color={column.color}
      empty={t('board-empty', 'Nothing here')}
      query={useStockDocuments(column.status)}
      Card={DocumentCard}
    />
  );
};

export const StockDocumentsBoard = () => {
  const { t } = useTranslation('retail');
  const steps = useDocumentSteps();
  const posts = useCan()(PERMISSIONS.stockPost);

  const titleOf = (id: string) => {
    const column = COLUMNS.find((one) => one.status === id);

    return column ? t(column.key, column.label) : id;
  };

  return (
    <StatusBoard
      moves={posts ? [{ from: 'draft', to: 'posted', run: steps.post }] : []}
      titleOf={titleOf}
    >
      {COLUMNS.map((column) => (
        <DocumentColumn key={column.status} column={column} />
      ))}
    </StatusBoard>
  );
};
