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
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { EMPTY_LINE } from './OrderLines.tsx';
import { orderInput } from './OrderForm.tsx';
import { LinesFields, SaleFields, type SaleValues, Section, SubtotalLine } from './PosFields.tsx';
import { ORDER_TYPE, PAYMENT_TAB, useSellingRefresh } from './useOrders.ts';

const emptySale = (branchId = ''): SaleValues => ({
  branchId,
  customerId: '',
  companyId: '',
  billType: 'person',
  couponCode: '',
  pointsSpent: '',
  note: '',
  lines: [EMPTY_LINE],
});

export const PosPage = () => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();
  const refresh = useSellingRefresh();
  const form = useForm<SaleValues>({ defaultValues: emptySale() });

  const ringUp = useMutation(
    orpc.orders.create.mutationOptions({
      onSuccess: (order) => {
        refresh();
        form.reset(emptySale(order.branchId));
        open({ contentType: ORDER_TYPE, contentId: order.id, tab: PAYMENT_TAB });
      },
    }),
  );

  const save = form.handleSubmit((values) => ringUp.mutate({ kind: 'pos', ...orderInput(values) }));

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
          {ringUp.error && (
            <p role="alert" className="text-sm text-destructive">
              {ringUp.error.message}
            </p>
          )}
          <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background/95 py-3 backdrop-blur">
            <Button
              type="button"
              variant="ghost"
              disabled={!form.formState.isDirty}
              onClick={() => form.reset(emptySale(form.getValues('branchId')))}
            >
              {t('discard', 'Discard')}
            </Button>
            <Button type="submit" disabled={ringUp.isPending}>
              {t('ring-up', 'Ring up')}
            </Button>
          </div>
        </form>
      </ScrollArea>
    </PageContainer>
  );
};
