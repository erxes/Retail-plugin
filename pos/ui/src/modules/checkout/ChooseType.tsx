import { Select, Tabs } from 'erxes-ui';
import { useAtom, useSetAtom } from 'jotai';
import { useConfig } from '@/hooks/useConfig';
import { ORDER_TYPE_LABELS } from '@/lib/constants';
import type { OrderType } from '@/lib/types';
import { cartChangedAtom } from '@/store/cart.store';
import { orderTypeAtom } from '@/store/order.store';

export const ChooseType = () => {
  const { config } = useConfig();
  const [type, setType] = useAtom(orderTypeAtom);
  const setChanged = useSetAtom(cartChangedAtom);

  const options = config.pos.allowTypes.length
    ? config.pos.allowTypes
    : (['take'] satisfies OrderType[]);

  const choose = (next: OrderType) => {
    setType(next);
    setChanged(true);
  };

  if (options.length > 1 && options.length <= 4) {
    return (
      <Tabs<OrderType> value={type} onValueChange={choose} className="col-span-2">
        <Tabs.List
          variant="segment"
          aria-label="Захиалгын төрөл"
          className="grid w-full auto-cols-fr grid-flow-col"
        >
          {options.map((one) => (
            <Tabs.Trigger key={one} value={one} variant="segment" size="sm" className="min-w-0">
              <span className="truncate">{ORDER_TYPE_LABELS[one]}</span>
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </Tabs>
    );
  }

  return (
    <Select<OrderType> value={type} onValueChange={choose}>
      <Select.Trigger aria-label="Захиалгын төрөл" className="col-span-2 h-8">
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        {options.map((one) => (
          <Select.Item value={one} key={one}>
            {ORDER_TYPE_LABELS[one]}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};
