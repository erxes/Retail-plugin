import { ReportTable } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { boxesAndPieces } from './packs.ts';

/** The heads over a line's boxes, the pieces left over them, and what both come to. */
export const QuantityHeads = () => {
  const { t } = useTranslation('retail');

  return (
    <>
      <ReportTable.Head className="text-right">{t('boxes', 'Boxes')}</ReportTable.Head>
      <ReportTable.Head className="text-right">{t('pieces', 'Pieces')}</ReportTable.Head>
      <ReportTable.Head className="text-right">{t('quantity-in-all', 'In all')}</ReportTable.Head>
    </>
  );
};

/** A paper's line as a keeper counts it: whole boxes, then pieces, then all of it. */
export const QuantityCells = ({
  quantity,
  packSize,
}: {
  quantity: number;
  packSize: number | null;
}) => {
  const { boxes, pieces } = boxesAndPieces(quantity, packSize);

  return (
    <>
      <ReportTable.Cell className="text-right">{boxes || ''}</ReportTable.Cell>
      <ReportTable.Cell className="text-right">{pieces || ''}</ReportTable.Cell>
      <ReportTable.Cell className="text-right">{quantity}</ReportTable.Cell>
    </>
  );
};
