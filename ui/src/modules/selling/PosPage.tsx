import { IconCashRegister } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Button,
  PageContainer,
  PageHeader,
  ScrollArea,
  useOpenRecord,
} from 'erxes-ui';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { emptyOrder, orderInput } from './OrderForm.tsx';
import {
  LinesFields,
  NO_PAYMENT,
  PayFields,
  paymentInput,
  type PayValues,
  SaleFields,
  type SaleValues,
  Section,
  SubtotalLine,
  useSubtotal,
} from './PosFields.tsx';
import { ORDER_TYPE, useSellingRefresh } from './useOrders.ts';

/** The till: ring a sale up and take its payment; it is delivered in one step. */
export const PosPage = () => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const refresh = useSellingRefresh();
  const form = useForm<SaleValues>({ defaultValues: emptyOrder() });
  const pay = useForm<PayValues>({ defaultValues: NO_PAYMENT });
  const subtotal = useSubtotal(form.control);
  const companyId = useWatch({ control: form.control, name: 'companyId' });

  const checkout = useMutation(
    orpc.orders.checkout.mutationOptions({
      onSuccess: (order) => {
        refresh();
        form.reset(emptyOrder(order.branchId));
        pay.reset(NO_PAYMENT);
        open({ contentType: ORDER_TYPE, contentId: order.id });
      },
    }),
  );

  const save = form.handleSubmit((values) =>
    checkout.mutate({
      ...orderInput(values),
      kind: 'pos',
      payment: paymentInput(pay.getValues(), subtotal),
    }),
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('till', 'Till'), icon: IconCashRegister }]} />
        </PageHeader.Start>
      </PageHeader>
      <ScrollArea className="min-h-0 flex-1">
        <form
          className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6"
          onSubmit={(event) => void save(event)}
        >
          <Section title={t('sale', 'Sale')}>
            <SaleFields control={form.control} />
          </Section>
          <Section title={t('products', 'Products')}>
            <LinesFields control={form.control} />
            <SubtotalLine control={form.control} />
          </Section>
          <Section title={t('payment', 'Payment')}>
            <PayFields control={pay.control} withCredit={companyId !== ''} />
          </Section>
          {checkout.error && (
            <p role="alert" className="text-sm text-destructive">
              {checkout.error.message}
            </p>
          )}
          <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background/95 py-3 backdrop-blur">
            <Button
              type="button"
              variant="ghost"
              disabled={!form.formState.isDirty}
              onClick={() => {
                form.reset(emptyOrder(form.getValues('branchId')));
                pay.reset(NO_PAYMENT);
              }}
            >
              {t('discard', 'Discard')}
            </Button>
            <Button type="submit" disabled={checkout.isPending}>
              {t('ring-up', 'Ring up')}
            </Button>
          </div>
        </form>
      </ScrollArea>
    </PageContainer>
  );
};
