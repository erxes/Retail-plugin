import { IconCategory, IconHash, IconPackage, IconStack2, IconWallet } from '@tabler/icons-react';
import { Badge, RecordTable, type RecordTableColumnDef, RecordTableInlineCell } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney, formatNum } from '@/lib/money';
import type { ReportProductTotal } from './reportTotals';

type ProductRow = ReportProductTotal & { rank: number };

const Money = ({ amount }: { amount: number }) => {
  const { currency } = useConfig();

  return formatMoney(amount, currency);
};

/** What a product sold for comes before its category: a tablet has no room for both. */
const columns: RecordTableColumnDef<ProductRow>[] = [
  {
    id: 'rank',
    size: 48,
    enableResizing: false,
    header: () => <RecordTable.InlineHead icon={IconHash} label="" />,
    cell: ({ row }) => (
      <RecordTableInlineCell variant="muted">
        <span className="tabular-nums">{row.original.rank}</span>
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'name',
    size: 260,
    header: () => <RecordTable.InlineHead icon={IconPackage} label="Бараа" />,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        <span className="truncate font-medium">{row.original.name}</span>
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'count',
    size: 100,
    header: () => <RecordTable.InlineHead icon={IconStack2} label="Тоо" />,
    cell: ({ row }) => (
      <RecordTableInlineCell className="justify-end">
        <span className="font-medium tabular-nums">{formatNum(row.original.count)}</span>
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'amount',
    size: 140,
    header: () => <RecordTable.InlineHead icon={IconWallet} label="Дүн" />,
    cell: ({ row }) => (
      <RecordTableInlineCell className="justify-end">
        <span className="font-semibold tabular-nums">
          <Money amount={row.original.amount} />
        </span>
      </RecordTableInlineCell>
    ),
  },
  {
    id: 'category',
    size: 160,
    header: () => <RecordTable.InlineHead icon={IconCategory} label="Ангилал" />,
    cell: ({ row }) => (
      <RecordTableInlineCell>
        {row.original.category ? (
          <Badge variant="secondary">{row.original.category}</Badge>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </RecordTableInlineCell>
    ),
  },
];

export const ReportProductsTable = ({ products }: { products: ReportProductTotal[] }) => (
  <RecordTable.Provider
    columns={columns}
    data={products.map((product, index) => ({ ...product, rank: index + 1 }))}
    tableId="pos_report_products"
  >
    <RecordTable>
      <RecordTable.Header />
      <RecordTable.Body>
        <RecordTable.RowList />
      </RecordTable.Body>
    </RecordTable>
  </RecordTable.Provider>
);
