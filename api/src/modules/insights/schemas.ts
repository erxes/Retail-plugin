import { z } from 'zod';
import { RETURN_REASONS } from '#/db/schema.ts';

const INSIGHT_KINDS = [
  'runout',
  'overdue_credit',
  'expiring_lots',
  'return_reason',
  'slow_movers',
] as const;

export const SEVERITIES = ['critical', 'warning', 'info'] as const;

export const Insight = z.object({
  key: z.string(),
  kind: z.enum(INSIGHT_KINDS),
  severity: z.enum(SEVERITIES),
  value: z.number(),
  count: z.number(),
  amount: z.number(),
  productId: z.string().nullable(),
  branchId: z.string().nullable(),
  companyId: z.string().nullable(),
  reason: z.enum(RETURN_REASONS).nullable(),
  series: z.array(z.number()),
});

export type Insight = z.infer<typeof Insight>;

export const insightOf = ({
  subject,
  level,
  ...fields
}: Pick<Insight, 'kind' | 'severity' | 'value'> &
  Partial<Insight> & { subject: string; level: number }): Insight => ({
  key: `${fields.kind}:${subject}#${Math.max(0, Math.floor(level))}`,
  count: 0,
  amount: 0,
  productId: null,
  branchId: null,
  companyId: null,
  reason: null,
  series: [],
  ...fields,
});

export const dismissedKey = (key: string) => {
  const at = key.lastIndexOf('#');
  const level = Number(key.slice(at + 1));

  return at > 0 && Number.isInteger(level)
    ? { subject: key.slice(0, at), level }
    : { subject: key, level: 0 };
};
