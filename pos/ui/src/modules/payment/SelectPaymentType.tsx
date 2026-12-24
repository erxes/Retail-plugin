import {
  type Icon,
  IconBuildingBank,
  IconChevronRight,
  IconCoins,
  IconQrcode,
  IconTicket,
  IconWallet,
} from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import type { ReactNode } from 'react';
import { useActiveOrder } from '@/hooks/useActiveOrder';
import { useConfig } from '@/hooks/useConfig';
import { useErxesOff } from '@/hooks/useSyncStatus';
import { currentPaymentTypeAtom } from '@/store/ui.store';
import { CODE_TERM, GATEWAY_PREFIX, isBank, paymentLabel } from './labels';

/** Two beside each other once each has the room for its name: a till held upright has not. */
const TERMS = 'grid gap-3 @md:grid-cols-2';

const Term = ({
  icon: TermIcon,
  title,
  hint,
  type,
  disabled,
}: {
  icon: Icon;
  title: string;
  hint?: string;
  type: string;
  disabled: boolean;
}) => {
  const setType = useSetAtom(currentPaymentTypeAtom);

  return (
    <Button
      variant="outline"
      size="lg"
      className="h-auto w-full justify-between"
      onClick={() => setType(type)}
      disabled={disabled}
    >
      <span className="flex min-w-0 items-center gap-3 py-1.5">
        <span className="flex size-10 flex-none items-center justify-center rounded-md bg-primary/10 text-primary-text">
          <TermIcon className="size-5" />
        </span>
        <span className="min-w-0 text-left whitespace-normal">
          <span className="line-clamp-2">{title}</span>
          {hint && (
            <span className="line-clamp-2 text-xs font-normal text-muted-foreground">{hint}</span>
          )}
        </span>
      </span>
      <IconChevronRight className="text-muted-foreground" />
    </Button>
  );
};

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <>
    <p className="pb-2 pt-6 text-xs font-medium uppercase tracking-wide text-muted-foreground">
      {title}
    </p>
    <div className={TERMS}>{children}</div>
  </>
);

export const SelectPaymentType = () => {
  const { config } = useConfig();
  const { unpaid } = useActiveOrder();
  const off = useErxesOff();
  const types = config.pos.paymentTypes.filter((one) => !one.online);

  return (
    <div className="@container">
      <div className={TERMS}>
        <Term icon={IconWallet} title="Бэлнээр" type="cash" disabled={unpaid <= 0} />
        {types.map((one) => (
          <Term
            icon={isBank(one.type) ? IconBuildingBank : IconCoins}
            title={paymentLabel(config, one.type)}
            type={one.type}
            key={one.type}
            disabled={unpaid <= 0}
          />
        ))}
        <Term
          icon={IconTicket}
          title={paymentLabel(config, CODE_TERM)}
          hint={off ?? 'Кодыг уншуулах эсвэл бичнэ'}
          type={CODE_TERM}
          disabled={unpaid <= 0 || off !== null}
        />
      </div>
      {config.paymentGateways.length > 0 && (
        <Group title="Онлайн төлбөр · интернэт шаардлагатай">
          {config.paymentGateways.map((gateway) => (
            <Term
              icon={IconQrcode}
              title={gateway.name}
              hint={off ?? 'QR код уншуулна'}
              type={`${GATEWAY_PREFIX}${gateway.id}`}
              key={gateway.id}
              disabled={unpaid <= 0 || off !== null}
            />
          ))}
        </Group>
      )}
    </div>
  );
};
