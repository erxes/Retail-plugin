import { unitQueries } from '@erxes/core-contract/client';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { productQueries } from '@/products/productQueries.ts';
import { IconChevronRight, IconX } from '@tabler/icons-react';
import {
  Badge,
  BranchesInline,
  Button,
  CompaniesInline,
  cn,
  IconTip,
  ProductsInline,
  useFormat,
  useMoney,
  useOpenRecord,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CREDIT_ACCOUNT_TYPE } from '@/credit/useCredit.ts';
import { PRODUCT_TYPE } from '@/products/useProducts.ts';
import { CURRENCY } from '@/purchases/usePurchaseOrders.ts';
import { Sparkline } from './Sparkline.tsx';
import { type Insight, useDismissInsight } from './useInsights.ts';
import { useTold } from './useTold.ts';

type Severity = Insight['severity'];

const SEVERITY: Record<
  Severity,
  {
    key: string;
    label: string;
    badge: 'destructive' | 'warning' | 'info';
    icon: string;
  }
> = {
  critical: {
    key: 'insight-critical',
    label: 'Act now',
    badge: 'destructive',
    icon: 'bg-destructive/10 text-destructive-text',
  },
  warning: {
    key: 'insight-warning',
    label: 'Look soon',
    badge: 'warning',
    icon: 'bg-warning/10 text-warning-text',
  },
  info: {
    key: 'insight-info',
    label: 'Worth knowing',
    badge: 'info',
    icon: 'bg-primary/10 text-primary-text',
  },
};

const Subject = ({ insight }: { insight: Insight }) => {
  const { open } = useOpenRecord();
  const { productId, branchId, companyId } = insight;

  if (!productId && !branchId && !companyId) return null;

  return (
    <div className="flex min-w-0 items-center gap-2 text-xs">
      {productId && (
        <button
          type="button"
          className="min-w-0 truncate font-medium hover:underline"
          onClick={() => open({ contentType: PRODUCT_TYPE, contentId: productId })}
        >
          <ProductsInline productIds={[productId]} productQueries={productQueries} />
        </button>
      )}
      {companyId && (
        <button
          type="button"
          className="min-w-0 truncate font-medium hover:underline"
          onClick={() => open({ contentType: CREDIT_ACCOUNT_TYPE, contentId: companyId })}
        >
          <CompaniesInline companyIds={[companyId]} contacts={contactSearchQueries} />
        </button>
      )}
      {branchId && (
        <span className="max-w-40 truncate text-muted-foreground">
          <BranchesInline units={unitQueries} branchIds={[branchId]} />
        </span>
      )}
    </div>
  );
};

export const InsightCard = ({ insight, asOf }: { insight: Insight; asOf: number }) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const money = useMoney();
  const told = useTold(insight);
  const dismiss = useDismissInsight();
  const severity = SEVERITY[insight.severity];
  const KindIcon = told.icon;
  const hide = t('insight-hide', 'Hide for a week');

  return (
    <article className="flex flex-col gap-3 rounded-lg border bg-background p-4 shadow-xs">
      <header className="flex items-center gap-2">
        <span className={cn('flex size-8 items-center justify-center rounded-md', severity.icon)}>
          <KindIcon className="size-4" />
        </span>
        <h3 className="min-w-0 flex-1 truncate text-sm font-medium">{told.title}</h3>
        <Badge variant={severity.badge}>{t(severity.key, severity.label)}</Badge>
        <IconTip label={hide}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={hide}
            disabled={dismiss.isPending}
            onClick={() => dismiss.mutate({ key: insight.key })}
          >
            <IconX />
          </Button>
        </IconTip>
      </header>
      <div className="flex items-end justify-between gap-4">
        <span className="text-2xl font-semibold tabular-nums">{told.value}</span>
        {insight.series.some((value) => value > 0) && (
          <Sparkline
            series={insight.series}
            asOf={asOf}
            label={told.title}
            format={(value) => (insight.kind === 'runout' ? number(value) : money(value, CURRENCY))}
          />
        )}
      </div>
      <p className="text-xs text-muted-foreground">{told.note}</p>
      <footer className="mt-auto flex items-center justify-between gap-2">
        <Subject insight={insight} />
        <Link
          to={told.to}
          className="ml-auto flex shrink-0 items-center gap-1 text-xs text-primary-text hover:underline"
        >
          {told.action}
          <IconChevronRight className="size-3" />
        </Link>
      </footer>
    </article>
  );
};
