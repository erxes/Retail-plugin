import { ORPCError } from '@orpc/client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertDialog, Button, Input, Label, Spinner, toast } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { type Ref, useRef, useState } from 'react';
import { useConfig } from '@/hooks/useConfig';
import { orpc, refreshOrders } from '@/lib/orpc';
import { shortNumber } from '@/lib/utils';
import type { OrderRow } from '@/lib/types';
import { activeOrderIdAtom } from '@/store/cart.store';
import { setInitialAtom } from '@/store/order.store';
import { useHistoryPanel } from './useHistoryPanel';

const useCancel = (order: OrderRow, close: () => void) => {
  const { config } = useConfig();
  const queryClient = useQueryClient();
  const activeId = useAtomValue(activeOrderIdAtom);
  const setInitial = useSetAtom(setInitialAtom);
  const [panel, setPanel] = useHistoryPanel();
  const [wrong, setWrong] = useState(false);

  const cancel = useMutation(
    orpc.orders.cancel.mutationOptions({
      onSuccess: async () => {
        close();

        if (activeId === order.id) setInitial(config.pos.allowTypes[0]);

        if (panel?.id === order.id) setPanel(null);

        await refreshOrders(queryClient);
      },
      onError: (error) => {
        if (error instanceof ORPCError && error.code === 'FORBIDDEN') {
          setWrong(true);

          return;
        }

        toast({ variant: 'destructive', description: error.message });
        close();
        void refreshOrders(queryClient);
      },
    }),
  );

  return { cancel, wrong, setWrong, hasPassword: config.pos.orderPassword };
};

const PasswordField = ({
  ref,
  wrong,
  onChange,
}: {
  ref: Ref<HTMLInputElement>;
  wrong: boolean;
  onChange: () => void;
}) => (
  <div className="flex flex-col gap-2">
    <Label htmlFor="cancel-password">Захиалга устгах нууц үг</Label>
    <Input
      ref={ref}
      id="cancel-password"
      type="password"
      name="password"
      autoComplete="off"
      aria-invalid={wrong || undefined}
      aria-describedby="cancel-password-hint"
      onChange={onChange}
    />
    <p
      id="cancel-password-hint"
      className={wrong ? 'text-xs text-destructive-text' : 'text-xs text-muted-foreground'}
    >
      {wrong ? 'Нууц үг буруу байна' : 'Баталгаажуулах нууц үгээ оруулна уу'}
    </p>
  </div>
);

export const OrderCancel = ({
  order,
  open,
  onOpenChange,
}: {
  order: OrderRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { cancel, wrong, setWrong, hasPassword } = useCancel(order, () => onOpenChange(false));
  const passwordRef = useRef<HTMLInputElement>(null);

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Content initialFocus={hasPassword ? passwordRef : undefined}>
        <AlertDialog.Header>
          <AlertDialog.Title>
            <span className="tabular-nums">{shortNumber(order.number)}</span> захиалгыг устгах уу?
          </AlertDialog.Title>
          <AlertDialog.Description>
            Энэ үйлдлийг буцаах боломжгүй. Захиалга бүрмөсөн устгагдана.
          </AlertDialog.Description>
        </AlertDialog.Header>
        <form
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();

            const password = new FormData(event.currentTarget).get('password');

            cancel.mutate({
              id: order.id,
              password: typeof password === 'string' ? password : undefined,
            });
          }}
        >
          {hasPassword && (
            <PasswordField ref={passwordRef} wrong={wrong} onChange={() => setWrong(false)} />
          )}
          <AlertDialog.Footer>
            <AlertDialog.Cancel>Болих</AlertDialog.Cancel>
            <Button variant="destructive" type="submit" disabled={cancel.isPending}>
              {cancel.isPending && <Spinner size="sm" />}
              Устгах
            </Button>
          </AlertDialog.Footer>
        </form>
      </AlertDialog.Content>
    </AlertDialog>
  );
};
