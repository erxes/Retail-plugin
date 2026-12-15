import type { BUYER_KINDS } from '@retail/api/pos-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast, useConfirm, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';
import { COMPANY_TYPE, type ContactStatus, CUSTOMER_TYPE } from './useContacts.ts';

/** A contact as the till and retail's pages tell them apart: a person, or a company. */
export type ContactKind = (typeof BUYER_KINDS)[number];

export const useContactsRefresh = () => {
  const queryClient = useQueryClient();

  return () => {
    for (const queryKey of [orpc.customers.key(), orpc.companies.key()])
      void queryClient.invalidateQueries({ queryKey });
  };
};

const onError = (error: Error) => toast({ variant: 'destructive', description: error.message });

export const useContactSteps = () => {
  const { t } = useTranslation('retail');
  const { confirm } = useConfirm();
  const { dismiss } = useOpenRecord();
  const refresh = useContactsRefresh();

  const leaves = (contentType: string) => ({
    onSuccess: ({ id }: { id: string }) => {
      dismiss({ contentType, contentId: id });
      refresh();
    },
    onError,
  });

  const statusOptions = { onSuccess: refresh, onError };

  const customerStatus = useMutation(orpc.customers.setStatus.mutationOptions(statusOptions));

  const companyStatus = useMutation(orpc.companies.setStatus.mutationOptions(statusOptions));

  const removeCustomer = useMutation(orpc.customers.remove.mutationOptions(leaves(CUSTOMER_TYPE)));

  const removeCompany = useMutation(orpc.companies.remove.mutationOptions(leaves(COMPANY_TYPE)));

  const setStatus = (kind: ContactKind, id: string, status: ContactStatus) =>
    kind === 'customer'
      ? customerStatus.mutate({ id, status })
      : companyStatus.mutate({ id, status });

  const confirmRemove = (kind: ContactKind, id: string) =>
    void confirm({
      message:
        kind === 'customer'
          ? t('customer-delete-confirm', 'Delete this customer?')
          : t('company-delete-confirm', 'Delete this company?'),
    }).then(() =>
      kind === 'customer' ? removeCustomer.mutate({ id }) : removeCompany.mutate({ id }),
    );

  return {
    archive: (kind: ContactKind, id: string) => setStatus(kind, id, 'archived'),
    restore: (kind: ContactKind, id: string) => setStatus(kind, id, 'active'),
    remove: confirmRemove,
    pending:
      customerStatus.isPending ||
      companyStatus.isPending ||
      removeCustomer.isPending ||
      removeCompany.isPending,
  };
};
