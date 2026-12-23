import { memberQueries, unitQueries } from '@erxes/core-contract/client';
import type { InferClientOutputs } from '@orpc/client';
import { useQuery } from '@tanstack/react-query';
import { localTimeZone, memberName, useFormat, useMembersById, useUnits } from 'erxes-ui';
import type { Client } from '@retail/api';
import { useGoneProduct, useProductsNamed } from '~/components/products.tsx';
import { orpc } from '~/orpc.ts';

type Report = InferClientOutputs<Client>['reports']['sales'];

export type SalesAmounts = Report['totals'];

export type SalesRow = SalesAmounts & { key: string; label: string };

export const TOP_PRODUCTS = 20;

const named = <T extends SalesAmounts>(
  rows: T[] | undefined,
  keyOf: (row: T) => string,
  nameOf: (key: string) => string | undefined,
): SalesRow[] =>
  (rows ?? []).map((row) => ({ ...row, key: keyOf(row), label: nameOf(keyOf(row)) ?? '—' }));

export const useSalesReport = (from: string, to: string, branchId: string | undefined) => {
  const format = useFormat();

  const report = useQuery(
    orpc.reports.sales.queryOptions({
      input: { from, to, branchId, timeZone: localTimeZone() ?? 'UTC' },
    }),
  );

  const { units } = useUnits(unitQueries, 'branch');

  const members = useMembersById(
    report.data?.cashiers.map((row) => row.createdBy) ?? [],
    memberQueries,
  );

  const ids = report.data?.products.slice(0, TOP_PRODUCTS).map((row) => row.productId) ?? [];
  const { byId, loading } = useProductsNamed(ids);
  const gone = useGoneProduct();

  const member = (id: string) => {
    const found = members.get(id);

    return found ? memberName(found) : undefined;
  };

  return {
    report,
    totals: report.data?.totals,
    days: named(
      report.data?.days,
      (row) => row.day,
      (day) => format.date(`${day}T00:00:00`),
    ),
    branches: named(
      report.data?.branches,
      (row) => row.branchId,
      (id) => units.find((unit) => unit.id === id)?.name,
    ),
    cashiers: named(report.data?.cashiers, (row) => row.createdBy, member),
    products: (report.data?.products.slice(0, TOP_PRODUCTS) ?? []).map((row) => ({
      ...row,
      name: byId.get(row.productId)?.name ?? (loading ? '…' : gone),
      code: byId.get(row.productId)?.code ?? '',
    })),
  };
};

export type SalesReport = ReturnType<typeof useSalesReport>;
