import type { InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { IconDoorEnter, IconTransform } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, PanelField, PanelSection } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { FormError } from '~/components/FormError.tsx';
import { useAsk } from '~/components/useAsk.ts';
import { orpc } from '~/orpc.ts';
import { type Place, usePlacesRefresh } from './usePlaces.ts';

/** A warehouse set up with gates as branches: what moving to retail's gates would do, then do it. */
export const OldGates = ({ place }: { place: Place }) => {
  const { t } = useTranslation('retail');
  const refresh = usePlacesRefresh();
  const { ask } = useAsk();
  const check = useMutation(orpc.places.convertGates.mutationOptions());

  const run = useMutation(
    orpc.places.convertGates.mutationOptions({
      onSuccess: () => {
        refresh();
        check.reset();
      },
    }),
  );

  const measured = check.data;
  const departmentId = place.departmentId ?? undefined;

  if (!measured)
    return (
      <PanelSection title={t('old-gates', 'Gates as branches')}>
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          disabled={check.isPending}
          onClick={() => check.mutate({ warehouseBranchId: place.branchId, departmentId })}
        >
          <IconTransform />
          {t('old-gates-check', 'Check for gates set up as branches')}
        </Button>
        <FormError error={check.error} />
      </PanelSection>
    );

  return (
    <Measured
      measured={measured}
      converting={run.isPending}
      error={run.error}
      onConvert={() =>
        ask(
          {
            message: t(
              'old-gates-confirm',
              'Make these gates retail’s and move their stock to the warehouse? Core keeps the old branches.',
            ),
            act: t('old-gates-convert', 'Convert'),
          },
          () => run.mutate({ warehouseBranchId: place.branchId, departmentId, dryRun: false }),
        )
      }
    />
  );
};

type Measurement = InferClientOutputs<Client>['places']['convertGates'];

/** What the check found: each old gate's products and units, and what is still open. */
const Measured = ({
  measured,
  converting,
  error,
  onConvert,
}: {
  measured: Measurement;
  converting: boolean;
  error: Error | null;
  onConvert: () => void;
}) => {
  const { t } = useTranslation('retail');

  if (measured.gates.length === 0 && measured.unplacedUnits === 0)
    return (
      <PanelSection title={t('old-gates', 'Gates as branches')}>
        <p className="px-2 text-xs text-muted-foreground">
          {t('old-gates-none', 'None: the warehouse is set up the new way')}
        </p>
      </PanelSection>
    );

  return (
    <PanelSection title={t('old-gates', 'Gates as branches')}>
      {measured.gates.map((gate) => (
        <PanelField key={gate.branchId} icon={IconDoorEnter} label={gate.name}>
          <span className="px-2 text-xs">
            {t('old-gate-facts', {
              products: gate.products,
              units: gate.units,
              defaultValue: '{{products}} products, {{units}} units',
            })}
          </span>
        </PanelField>
      ))}
      <p className="px-2 text-xs text-muted-foreground">
        {measured.ready
          ? t('old-gates-ready', 'Nothing is open: the stock moves once, in its lots')
          : t('old-gates-open', {
              orders: measured.openOrders,
              drafts: measured.draftDocuments,
              lists: measured.openLists,
              held: measured.heldLots,
              defaultValue:
                'Open first: {{orders}} orders, {{drafts}} drafts, {{lists}} pick lists, {{held}} held lots',
            })}
      </p>
      <Button
        size="sm"
        className="self-start"
        disabled={!measured.ready || converting}
        onClick={onConvert}
      >
        <IconTransform />
        {t('old-gates-convert', 'Convert')}
      </Button>
      <FormError error={error} />
    </PanelSection>
  );
};
