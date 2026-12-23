import { IconBuildingBank, IconPlus, IconTrash } from '@tabler/icons-react';
import { Button, Input, PanelFormRow } from 'erxes-ui';
import { type Control, Controller, useFieldArray } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import type { PlaceValues } from './placeRows.tsx';

/** The accounts a place takes transfers to on delivery, beside cash, points and credit. */
export const PaymentTypesRows = ({ control }: { control: Control<PlaceValues> }) => {
  const { t } = useTranslation('retail');
  const { fields, append, remove } = useFieldArray({ control, name: 'paymentTypes' });

  return (
    <PanelFormRow
      label={t('delivery-payments', 'Delivery payments')}
      icon={IconBuildingBank}
      hint={t(
        'delivery-payments-hint',
        'The accounts a shop pays into on delivery: a code (khanbank) and its name',
      )}
    >
      <div className="flex flex-col gap-2">
        {fields.map((row, index) => (
          <div key={row.id} className="flex items-center gap-2">
            <Controller
              control={control}
              name={`paymentTypes.${index}.type`}
              rules={{ pattern: /^[a-z0-9_-]+$/ }}
              render={({ field }) => (
                <Input
                  {...field}
                  className="w-28"
                  aria-label={t('payment-code', 'Code')}
                  placeholder="khanbank"
                />
              )}
            />
            <Controller
              control={control}
              name={`paymentTypes.${index}.title`}
              rules={{ required: true }}
              render={({ field }) => (
                <Input
                  {...field}
                  className="flex-1"
                  aria-label={t('payment-title', 'Name')}
                  placeholder={t('payment-title-placeholder', 'ХасБанк шилжүүлэг')}
                />
              )}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('remove', 'Remove')}
              onClick={() => remove(index)}
            >
              <IconTrash />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => append({ type: '', title: '' })}
        >
          <IconPlus />
          {t('add-payment-type', 'Add an account')}
        </Button>
      </div>
    </PanelFormRow>
  );
};
