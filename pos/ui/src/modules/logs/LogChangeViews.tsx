import { IconArrowRight, IconFileDiff, IconHistory, IconPackage } from '@tabler/icons-react';
import { PanelField, PanelSection } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { formatMoney } from '@/lib/money';
import {
  discountIsAmount,
  fieldChanges,
  fieldLabel,
  formatValue,
  isEmptyValue,
  type itemChanges,
  objectEntries,
  type OrderLog,
} from './orderLogUtils';
import { useLogFormat } from './useUserLabel';

type Items = NonNullable<ReturnType<typeof itemChanges>>;

type Change = OrderLog['changes'][number];

const ValueView = ({
  field,
  value,
  isAmount,
}: {
  field: string;
  value: unknown;
  isAmount: boolean;
}) => {
  const format = useLogFormat();
  const entries = objectEntries(value);

  if (!entries?.length) {
    return <span className="break-all">{formatValue(field, value, format, isAmount)}</span>;
  }

  return (
    <span className="flex flex-col gap-0.5">
      {entries.map(([key, entry]) => (
        <span key={key} className="flex min-w-0 gap-2">
          <span className="flex-none text-muted-foreground">{fieldLabel(key)}</span>
          <span className="min-w-0 break-all">{formatValue(key, entry, format)}</span>
        </span>
      ))}
    </span>
  );
};

const ChangeValue = ({ log, change }: { log: OrderLog; change: Change }) => {
  const after = (
    <ValueView
      field={change.field}
      value={change.newValue}
      isAmount={discountIsAmount(log, 'newValue')}
    />
  );

  if (isEmptyValue(change.oldValue)) {
    return <span className="block min-w-0 py-1.5 font-medium">{after}</span>;
  }

  return (
    <span className="flex min-w-0 items-start gap-1.5 py-1.5">
      <span className="min-w-0 text-muted-foreground line-through decoration-muted-foreground/40">
        <ValueView
          field={change.field}
          value={change.oldValue}
          isAmount={discountIsAmount(log, 'oldValue')}
        />
      </span>
      <IconArrowRight
        className="mt-0.5 size-3 flex-none text-muted-foreground"
        aria-label="болсон"
      />
      <span className="min-w-0 font-medium">{after}</span>
    </span>
  );
};

export const FieldChanges = ({ log }: { log: OrderLog }) => {
  const changes = fieldChanges(log);

  return (
    <PanelSection title={`Өөрчлөлт (${changes.length})`}>
      {!changes.length && (
        <p className="px-1 text-xs text-muted-foreground">Өөрчлөгдсөн талбар байхгүй</p>
      )}
      {changes.map((change) => (
        <PanelField
          key={change.field}
          icon={IconFileDiff}
          label={fieldLabel(change.field)}
          cell={false}
        >
          <div className="px-2 text-xs">
            <ChangeValue log={log} change={change} />
          </div>
        </PanelField>
      ))}
    </PanelSection>
  );
};

const ItemsSnapshot = ({ title, items }: { title: string; items: Items['before'] }) => {
  const { currency } = useConfig();

  return (
    <PanelSection title={`${title} (${items.length})`}>
      {!items.length && <p className="px-1 text-xs text-muted-foreground">Бараагүй</p>}
      {items.map((item) => (
        <PanelField
          key={item.id}
          icon={IconPackage}
          label={item.name || item.productId}
          cell={false}
        >
          <span className="flex w-full flex-col gap-0.5 px-2 py-1.5 text-xs">
            <span className="flex items-baseline justify-between gap-2 tabular-nums">
              <span>
                {item.quantity} × {formatMoney(item.unitPrice, currency)}
              </span>
              {item.discount ? (
                <span className="text-muted-foreground">
                  −{formatMoney(item.discount, currency)}
                </span>
              ) : null}
            </span>
            {item.description && (
              <span className="wrap-break-word text-muted-foreground">{item.description}</span>
            )}
          </span>
        </PanelField>
      ))}
    </PanelSection>
  );
};

export const ItemChanges = ({ items }: { items: Items }) => (
  <>
    {Boolean(items.actions.length) && (
      <PanelSection title="Үйлдэл">
        {items.actions.map((action) => (
          <PanelField
            key={action.itemId}
            icon={IconHistory}
            label={action.productName || action.productId}
            cell={false}
          >
            <span className="flex min-h-7 items-center px-2 text-xs tabular-nums">
              {action.action === 'removed' ? 'Устгасан' : 'Тоо бууруулсан'}: {action.beforeCount} →{' '}
              {action.afterCount}
            </span>
          </PanelField>
        ))}
      </PanelSection>
    )}
    <ItemsSnapshot title="Өмнө" items={items.before} />
    <ItemsSnapshot title="Дараа" items={items.after} />
  </>
);
