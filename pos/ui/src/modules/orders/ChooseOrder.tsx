import { IconCheck } from '@tabler/icons-react';
import { Tooltip, badgeVariants, cn } from 'erxes-ui';
import { ORDER_STATUS_LABELS } from '@/lib/constants';
import type { OrderRow, OrderStatus } from '@/lib/types';

const TINTS = {
  pending: 'warning',
  complete: 'info',
  new: 'secondary',
  return: 'secondary',
} as const satisfies Record<OrderStatus, string>;

export const ChooseOrder = ({
  order,
  active,
  onChoose,
}: {
  order: OrderRow;
  active: boolean;
  onChoose: () => void;
}) => {
  const [day, number] = order.number.split('_');

  return (
    <Tooltip>
      <Tooltip.Trigger
        render={
          <button
            type="button"
            aria-pressed={active}
            className={cn(
              badgeVariants({ variant: active ? 'default' : TINTS[order.status], size: 'lg' }),
              'flex-none cursor-pointer tabular-nums hover:shadow-xs',
            )}
            onClick={onChoose}
          />
        }
      >
        {active && <IconCheck aria-hidden />}
        {number}
      </Tooltip.Trigger>
      <Tooltip.Content>
        {day} · {ORDER_STATUS_LABELS[order.status]}
      </Tooltip.Content>
    </Tooltip>
  );
};
