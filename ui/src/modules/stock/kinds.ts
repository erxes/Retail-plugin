import {
  type Icon,
  IconArrowsExchange,
  IconClipboardList,
  IconFileMinus,
  IconPackageExport,
  IconPackageImport,
} from '@tabler/icons-react';
import type { StockDocument } from './useStockDocuments.ts';

export type StockKind = StockDocument['kind'];

export const STOCK_KINDS: StockKind[] = ['receipt', 'issue', 'transfer', 'adjustment', 'count'];

export const KIND_INFO: Record<StockKind, { icon: Icon; key: string; label: string }> = {
  receipt: { icon: IconPackageImport, key: 'kind-receipt', label: 'Receipt' },
  issue: { icon: IconPackageExport, key: 'kind-issue', label: 'Issue' },
  transfer: { icon: IconArrowsExchange, key: 'kind-transfer', label: 'Transfer' },
  adjustment: { icon: IconFileMinus, key: 'kind-adjustment', label: 'Write-off act' },
  count: { icon: IconClipboardList, key: 'kind-count', label: 'Stock count' },
};
