import { Table } from 'erxes-ui';
import { formatNum } from '@/lib/money';
import type { PaymentRow } from './coverDetails';
import { AmountInput, CoverBlock, Difference } from './coverUi';

export const CoverPayments = ({
  rows,
  onCounted,
}: {
  rows: PaymentRow[];
  onCounted: (type: string, counted: number) => void;
}) => (
  <CoverBlock title="Бусад төлбөр" description="Карт, цахим болон бусад төлбөрийн тоолсон дүн">
    <Table variant="card">
      <Table.Header>
        <Table.Row>
          <Table.Head className="w-1/3">Төрөл</Table.Head>
          <Table.Head className="text-right">Систем</Table.Head>
          <Table.Head className="text-right">Тоолсон</Table.Head>
          <Table.Head className="text-right">Зөрүү</Table.Head>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {rows.map((row) => (
          <Table.Row key={row.type}>
            <Table.Cell>
              <span className="block truncate px-2 font-medium">{row.title}</span>
            </Table.Cell>
            <Table.Cell>
              <span className="block px-2 text-right tabular-nums text-muted-foreground">
                {formatNum(row.system)}
              </span>
            </Table.Cell>
            <Table.Cell>
              <AmountInput
                label={`${row.title} тоолсон дүн`}
                value={row.counted}
                onChange={(next) => onCounted(row.type, next)}
              />
            </Table.Cell>
            <Table.Cell>
              <span className="block px-2 text-right">
                <Difference
                  value={row.system - row.counted}
                  pending={!row.counted && Boolean(row.system)}
                />
              </span>
            </Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table>
  </CoverBlock>
);
