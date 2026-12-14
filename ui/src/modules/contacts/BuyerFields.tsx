import { IconBuilding, IconUser } from '@tabler/icons-react';
import { CompaniesInline, CustomersInline, PanelField } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { contactSearchQueries } from './contactQueries.ts';

/** A record's customer and company as side panel rows, each one opening in core's panel. */
export const BuyerFields = ({
  customerId,
  companyId,
}: {
  customerId: string | null;
  companyId: string | null;
}) => {
  const { t } = useTranslation('retail');

  return (
    <>
      {customerId && (
        <PanelField icon={IconUser} label={t('customer', 'Customer')}>
          <span className="px-2 text-xs">
            <CustomersInline customerIds={[customerId]} contacts={contactSearchQueries} />
          </span>
        </PanelField>
      )}
      {companyId && (
        <PanelField icon={IconBuilding} label={t('company', 'Company')}>
          <span className="px-2 text-xs">
            <CompaniesInline companyIds={[companyId]} contacts={contactSearchQueries} />
          </span>
        </PanelField>
      )}
    </>
  );
};
