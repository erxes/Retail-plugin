import { PRODUCT_TYPE } from '@/products/useProducts.ts';
import { unitQueries } from '@erxes/core-contract/client';
import { type Icon, IconArrowUpRight, IconEdit } from '@tabler/icons-react';
import {
  Badge,
  BranchesInline,
  cn,
  Combobox,
  Command,
  Popover,
  RecordTable,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  useFormat,
  useMoney,
  useOpenRecord,
} from 'erxes-ui';
import { type ComponentType, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProductInline } from '~/components/products.tsx';
import { type Counted, useQuantityText } from '~/components/quantity.tsx';

export const head = (icon: Icon, label: string) => () => (
  <RecordTable.InlineHead icon={icon} label={label} />
);

export interface RowAction {
  value: string;
  icon: Icon;
  label: string;
  onSelect: () => void;
  destructive?: boolean;
}

export const RowMenu = ({ actions }: { actions: (RowAction | false)[] }) => {
  const [open, setOpen] = useState(false);
  const shown = actions.filter((action): action is RowAction => action !== false);

  // Nothing this member may do with the row.
  if (shown.length === 0) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={<RecordTable.MoreButton className="h-full w-full" />} />
      <Combobox.Content>
        <Command shouldFilter={false}>
          <Command.List>
            {shown.map(({ value, icon: ActionIcon, label, onSelect, destructive }) => (
              <Command.Item
                key={value}
                value={value}
                variant={destructive ? 'destructive' : 'default'}
                onSelect={() => {
                  setOpen(false);
                  onSelect();
                }}
              >
                <ActionIcon />
                {label}
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </Combobox.Content>
    </Popover>
  );
};

export const useEditAction = (canEdit: boolean, onSelect: () => void): RowAction => {
  const { t } = useTranslation('retail');

  return canEdit
    ? { value: 'edit', icon: IconEdit, label: t('edit', 'Edit'), onSelect }
    : { value: 'open', icon: IconArrowUpRight, label: t('open', 'Open'), onSelect };
};

export const moreColumn = <T extends { id: string }>(
  Menu: ComponentType<{ row: T }>,
): RecordTableColumnDef<T> => ({
  id: 'more',
  header: () => <RecordTable.ColumnSelector />,
  cell: ({ row }) => <Menu row={row.original} />,
  size: 33,
});

const ProductMenu = ({ row }: { row: { productId: string } }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();

  return (
    <RowMenu
      actions={[
        {
          value: 'edit-product',
          icon: IconEdit,
          label: t('edit-product', 'Edit product'),
          onSelect: () => open({ contentType: PRODUCT_TYPE, contentId: row.productId }),
        },
      ]}
    />
  );
};

export const productMoreColumn = <
  T extends { id: string; productId: string },
>(): RecordTableColumnDef<T> => moreColumn<T>(ProductMenu);

export const sticky = (name: string) => ['more', name];

export const AnchorCell = ({ onOpen, children }: { onOpen: () => void; children: ReactNode }) => (
  <RecordTableInlineCell>
    <RecordTableInlineCell.Anchor onClick={onOpen}>{children}</RecordTableInlineCell.Anchor>
  </RecordTableInlineCell>
);

export const TextCell = ({ children, muted }: { children: ReactNode; muted?: boolean }) => (
  <RecordTableInlineCell variant={muted ? 'muted' : 'default'}>
    <span className="truncate">{children}</span>
  </RecordTableInlineCell>
);

export const NumberCell = ({ value }: { value: number }) => (
  <RecordTableInlineCell className="justify-end">
    <span className="tabular-nums">{useFormat().number(value)}</span>
  </RecordTableInlineCell>
);

export const MinorMoneyCell = ({ value, currency }: { value: number; currency: string }) => (
  <RecordTableInlineCell className="justify-end">
    <span className="tabular-nums">{useMoney()(value, currency)}</span>
  </RecordTableInlineCell>
);

const stateLabel = (value: string) => {
  const words = value.replaceAll('_', ' ');

  return words.charAt(0).toUpperCase() + words.slice(1);
};

export const stateOptions = (
  t: ReturnType<typeof useTranslation<'retail'>>['t'],
  values: string[],
) => values.map((value) => ({ value, label: t(`state-${value}`, stateLabel(value)) }));

export const StateCell = ({ value }: { value: string }) => {
  const { t } = useTranslation('retail');

  return (
    <RecordTableInlineCell>
      <Badge variant="secondary">{t(`state-${value}`, stateLabel(value))}</Badge>
    </RecordTableInlineCell>
  );
};

/** A day in a list: «2026.12.22», whole in a narrow column in every language. */
export const DateCell = ({ value }: { value: Date | string | null }) => {
  const { date } = useFormat();

  return (
    <RecordTableInlineCell variant="muted">
      <span className="tabular-nums">{value ? date(value, 'yyyy.MM.dd') : ''}</span>
    </RecordTableInlineCell>
  );
};

export const ProductCell = ({ id }: { id: string }) => (
  <RecordTableInlineCell>
    <ProductInline id={id} />
  </RecordTableInlineCell>
);

/** A product the row names itself. */
export const NamedProductCell = ({ name, code }: { name: string; code: string | null }) => (
  <RecordTableInlineCell>
    <span className="min-w-0 truncate" title={name}>
      {name}
      {code && <span className="pl-1.5 text-muted-foreground">{code}</span>}
    </span>
  </RecordTableInlineCell>
);

/** A quantity as the product is counted: «4 хайрцаг 21 ш». */
export const QuantityCell = ({ value, counted }: { value: number; counted: Counted }) => {
  const quantityText = useQuantityText();

  return (
    <RecordTableInlineCell className="justify-end">
      <span className={cn('tabular-nums', value < 0 && 'text-destructive')}>
        {value === 0 ? '0' : quantityText(value, counted)}
      </span>
    </RecordTableInlineCell>
  );
};

export const BranchCell = ({ id }: { id: string | null }) => (
  <RecordTableInlineCell>
    {id && <BranchesInline units={unitQueries} branchIds={[id]} />}
  </RecordTableInlineCell>
);
