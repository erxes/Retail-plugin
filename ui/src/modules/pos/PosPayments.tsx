import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Checkbox, Input, Label, Select } from 'erxes-ui';
import { type Control, Controller, useFieldArray } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { SettingSwitch, SettingsCard } from '~/components/settings.tsx';
import { orpc } from '~/orpc.ts';
import { DEFAULT_EBARIMT, type PosValues } from './usePos.ts';

/** The ways the till takes money besides cash: a code the till keeps, and its name on the till. */
const PaymentTypes = ({ control, locked }: { control: Control<PosValues>; locked: boolean }) => {
  const { t } = useTranslation('retail');
  const { fields, append, remove } = useFieldArray({ control, name: 'paymentTypes' });

  return (
    <div className="flex flex-col gap-2">
      <Label>{t('payment-types', 'Payment types besides cash')}</Label>
      {fields.map((field, index) => (
        <div key={field.id} className="flex items-center gap-2">
          <Controller
            control={control}
            name={`paymentTypes.${index}.title`}
            render={({ field: title }) => (
              <Input
                {...title}
                disabled={locked}
                aria-label={t('payment-title', 'Name on the till')}
                placeholder={t('payment-title-placeholder', 'Card, QPay, transfer…')}
                className="min-w-0 flex-1"
              />
            )}
          />
          <Controller
            control={control}
            name={`paymentTypes.${index}.type`}
            render={({ field: type }) => (
              <Input
                {...type}
                disabled={locked}
                aria-label={t('payment-code', 'Code')}
                placeholder="card"
                className="w-32"
              />
            )}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={locked}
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
        className="self-start"
        disabled={locked}
        onClick={() => append({ type: '', title: '' })}
      >
        <IconPlus />
        {t('add-payment-type', 'Add a payment type')}
      </Button>
    </div>
  );
};

/** The gateways the till takes online payments through (QPay and the like), as core has them. */
const Gateways = ({ control, locked }: { control: Control<PosValues>; locked: boolean }) => {
  const { t } = useTranslation('retail');
  const options = useQuery(orpc.pos.options.queryOptions({ input: {} }));
  const gateways = options.data?.gateways ?? [];

  return (
    <Controller
      control={control}
      name="gatewayIds"
      render={({ field }) => (
        <div className="flex flex-col gap-2">
          <Label>{t('online-payments', 'Online payments')}</Label>
          {gateways.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {t(
                'no-gateways',
                'Connect QPay or another gateway in core’s Settings › Integrations.',
              )}
            </p>
          )}
          {gateways.map((gateway) => (
            <label key={gateway.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={field.value.includes(gateway.id)}
                disabled={locked}
                onCheckedChange={(on) =>
                  field.onChange(
                    on
                      ? [...field.value, gateway.id]
                      : field.value.filter((id) => id !== gateway.id),
                  )
                }
              />
              {gateway.name}
              <span className="text-muted-foreground">{gateway.integration}</span>
            </label>
          ))}
        </div>
      )}
    />
  );
};

/** The eBarimt config the till's receipts come from: core's default one unless another is picked. */
const EbarimtConfig = ({ control, locked }: { control: Control<PosValues>; locked: boolean }) => {
  const { t } = useTranslation('retail');
  const options = useQuery(orpc.pos.options.queryOptions({ input: {} }));
  const configs = options.data?.ebarimtConfigs ?? [];

  return (
    <Controller
      control={control}
      name="ebarimtId"
      render={({ field }) => (
        <Select
          value={field.value}
          disabled={locked}
          onValueChange={(next) => field.onChange(next ?? DEFAULT_EBARIMT)}
        >
          <Select.Trigger aria-label={t('ebarimt-config', 'eBarimt config')}>
            <Select.Value>
              {configs.find((config) => config.id === field.value)?.name ??
                t('default-ebarimt', 'Core’s default config')}
            </Select.Value>
          </Select.Trigger>
          <Select.Content>
            <Select.Item value={DEFAULT_EBARIMT}>
              {t('default-ebarimt', 'Core’s default config')}
            </Select.Item>
            {configs.map((config) => (
              <Select.Item key={config.id} value={config.id} disabled={!config.active}>
                {config.name}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      )}
    />
  );
};

export const PosPayments = ({
  control,
  locked,
}: {
  control: Control<PosValues>;
  locked: boolean;
}) => {
  const { t } = useTranslation('retail');

  return (
    <SettingsCard
      title={t('payments', 'Payments and receipts')}
      description={t(
        'pos-payments-hint',
        'Cash is always taken. Bank terminals and transfers are payment types; QPay goes through an online gateway.',
      )}
    >
      <PaymentTypes control={control} locked={locked} />
      <Gateways control={control} locked={locked} />
      <SettingSwitch
        control={control}
        name="issueEbarimt"
        disabled={locked}
        label={t('pos-ebarimt', 'Issue eBarimt receipts at the till')}
        hint={t(
          'pos-ebarimt-hint',
          'The till sends each paid order’s receipt to the store’s PosAPI, offline too.',
        )}
      />
      <EbarimtConfig control={control} locked={locked} />
    </SettingsCard>
  );
};
