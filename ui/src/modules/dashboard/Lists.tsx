import { unitQueries } from '@erxes/core-contract/client';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { productQueries } from '@/products/productQueries.ts';
import {
  Badge,
  BranchesInline,
  CompaniesInline,
  ProductsInline,
  useFormat,
  useOpenRecord,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { paths } from '~/layout/paths.ts';
import { CURRENCY, PURCHASE_ORDER_TYPE } from '@/purchases/usePurchaseOrders.ts';
import { STOCK_LEVEL_TYPE } from '@/replenishment/useStockLevels.ts';
import { KIND_INFO } from '@/stock/kinds.ts';
import { STOCK_DOCUMENT_TYPE } from '@/stock/useStockDocuments.ts';
import { Nothing, Tile } from './Tile.tsx';
import type { Overview } from './useRetailSummary.ts';

const isPast = (moment: Date) => moment.getTime() < Date.now();

const beforeToday = (day: Date) => day.getTime() < new Date().setHours(0, 0, 0, 0);

const ROW = 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs';

const Row = ({ onOpen, children }: { onOpen?: () => void; children: ReactNode }) => (
  <li>
    {onOpen ? (
      <button type="button" className={`${ROW} hover:bg-accent`} onClick={onOpen}>
        {children}
      </button>
    ) : (
      <div className={ROW}>{children}</div>
    )}
  </li>
);

const Product = ({ id }: { id: string }) => (
  <span className="min-w-0 flex-1 truncate font-medium">
    <ProductsInline productIds={[id]} productQueries={productQueries} />
  </span>
);

const Branch = ({ id }: { id: string }) => (
  <span className="max-w-32 truncate text-muted-foreground">
    <BranchesInline units={unitQueries} branchIds={[id]} />
  </span>
);

const Count = ({ count }: { count: number }) =>
  count > 0 ? <Badge variant="warning">{count}</Badge> : null;

export const ReorderTile = ({ reorder }: { reorder: Overview['reorder'] }) => {
  const { t } = useTranslation('retail');
  const { number } = useFormat();
  const { open } = useOpenRecord();

  return (
    <Tile
      title={t('to-order', 'To reorder')}
      badge={<Count count={reorder.count} />}
      to={paths.stockLevels}
      more={t('reorder', 'Reorder')}
    >
      {reorder.rules.length === 0 ? (
        <Nothing>{t('reorder-empty', 'Every product is above its minimum')}</Nothing>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {reorder.rules.map((rule) => (
            <Row
              key={rule.id}
              onOpen={() => open({ contentType: STOCK_LEVEL_TYPE, contentId: rule.id })}
            >
              <Product id={rule.productId} />
              <Branch id={rule.branchId} />
              <span className="w-20 text-right tabular-nums text-muted-foreground">
                {number(rule.available)} / {number(rule.minQuantity)}
              </span>
              <span className="w-14 text-right font-medium tabular-nums text-warning-text">
                +{number(rule.toOrder)}
              </span>
            </Row>
          ))}
        </ul>
      )}
    </Tile>
  );
};

export const LotsTile = ({ lots }: { lots: Overview['lots'] }) => {
  const { t } = useTranslation('retail');
  const { number, relative } = useFormat();

  return (
    <Tile
      title={t('expiring', 'Expiring within 30 days')}
      badge={<Count count={lots.expired + lots.soon} />}
      to={paths.lots}
      more={t('all-lots', 'All lots')}
    >
      {lots.lots.length === 0 ? (
        <Nothing>{t('expiring-empty', 'No lot expires within 30 days')}</Nothing>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {lots.lots.map((lot) => (
            <Row key={`${lot.productId}:${lot.branchId}:${lot.lotNumber}`}>
              <Product id={lot.productId} />
              <span className="text-muted-foreground">{lot.lotNumber}</span>
              <span className="w-10 text-right tabular-nums">{number(lot.quantity)}</span>
              <Badge variant={isPast(lot.expiresAt) ? 'destructive' : 'warning'}>
                {relative(lot.expiresAt)}
              </Badge>
            </Row>
          ))}
        </ul>
      )}
    </Tile>
  );
};

export const AwaitedTile = ({ purchases }: { purchases: NonNullable<Overview['purchases']> }) => {
  const { t } = useTranslation('retail');
  const { currency, date } = useFormat();
  const { open } = useOpenRecord();

  return (
    <Tile
      title={t('awaited', 'Awaited deliveries')}
      badge={<Count count={purchases.overdue} />}
      to={paths.purchaseOrders}
      more={t('purchase-orders', 'Purchase orders')}
    >
      {purchases.orders.length === 0 ? (
        <Nothing>{t('awaited-empty', 'No sent order is waiting for goods')}</Nothing>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {purchases.orders.map((order) => (
            <Row
              key={order.id}
              onOpen={() => open({ contentType: PURCHASE_ORDER_TYPE, contentId: order.id })}
            >
              <span className="font-medium">{order.number}</span>
              <span className="min-w-0 flex-1 truncate">
                <CompaniesInline contacts={contactSearchQueries} companyIds={[order.supplierId]} />
              </span>
              <span className="tabular-nums text-muted-foreground">
                {currency(order.value, CURRENCY)}
              </span>
              {order.expectedAt && (
                <Badge variant={beforeToday(order.expectedAt) ? 'destructive' : 'secondary'}>
                  {date(order.expectedAt)}
                </Badge>
              )}
            </Row>
          ))}
        </ul>
      )}
    </Tile>
  );
};

export const DocumentsTile = ({ documents }: { documents: Overview['documents'] }) => {
  const { t } = useTranslation('retail');
  const { relative } = useFormat();
  const { open } = useOpenRecord();

  return (
    <Tile
      title={t('recent-documents', 'Posted lately')}
      to={paths.documents}
      more={t('stock-documents', 'Stock documents')}
    >
      {documents.length === 0 ? (
        <Nothing>{t('documents-empty', 'No document posted yet')}</Nothing>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {documents.map((document) => {
            const { icon: KindIcon, key, label } = KIND_INFO[document.kind];

            return (
              <Row
                key={document.id}
                onOpen={() => open({ contentType: STOCK_DOCUMENT_TYPE, contentId: document.id })}
              >
                <KindIcon className="size-4 shrink-0 text-muted-foreground" />
                <span className="font-medium">{document.number}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {t(key, label)}
                </span>
                <Branch id={document.branchId} />
                <span className="w-24 text-right text-muted-foreground">
                  {document.postedAt ? relative(document.postedAt) : ''}
                </span>
              </Row>
            );
          })}
        </ul>
      )}
    </Tile>
  );
};

export const ProductsTile = ({ products }: { products: Overview['products'] }) => {
  const { t } = useTranslation('retail');
  const { currency, number } = useFormat();

  return (
    <Tile
      title={t('top-products', 'Most stock value')}
      to={paths.balances}
      more={t('stock-balances', 'Stock balances')}
    >
      {products.length === 0 ? (
        <Nothing>{t('stock-empty', 'Nothing in stock yet')}</Nothing>
      ) : (
        <ul className="-mx-2 flex flex-col">
          {products.map((product, index) => (
            <Row key={product.productId}>
              <span className="w-4 text-muted-foreground tabular-nums">{index + 1}</span>
              <Product id={product.productId} />
              <span className="tabular-nums text-muted-foreground">{number(product.quantity)}</span>
              <span className="w-28 text-right font-medium tabular-nums">
                {currency(product.value, CURRENCY)}
              </span>
            </Row>
          ))}
        </ul>
      )}
    </Tile>
  );
};
