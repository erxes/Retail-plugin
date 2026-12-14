import {
  IconAdjustments,
  IconGavel,
  IconMap2,
  IconSettings,
  IconStar,
  IconBuildingStore,
  IconCategory,
  IconPackage,
  IconFileInvoice,
  IconMapPin,
  IconTruck,
} from '@tabler/icons-react';
import type { IUIConfig } from 'erxes-ui';
import { lazy } from 'react';
import { paths } from '~/layout/paths.ts';
import { B2B_STORE_TYPE, DECISION_TAB, ZONE_TYPE } from '@/b2b/useB2b.tsx';
import { PURCHASE_ORDER_TYPE } from '@/purchases/usePurchaseOrders.ts';
import { STOCK_LEVEL_TYPE } from '@/replenishment/useStockLevels.ts';
import { STORE_VISIT_TYPE } from '@/visits/useVisits.tsx';
import { STOCK_DOCUMENT_TYPE } from '@/stock/useStockDocuments.ts';
import { PRODUCT_CATEGORY_TYPE, PRODUCT_TYPE } from '@/products/useProducts.ts';
import { contactRecordTypes } from '@/contacts/records.tsx';
import { creditRecordTypes } from '@/credit/records.tsx';
import { loyaltyRecordTypes } from '@/loyalty/records.tsx';
import { sellingRecordTypes } from '@/selling/records.tsx';
import { placeRecordTypes } from '@/places/records.tsx';
import { repRecordTypes } from '@/reps/records.tsx';
import { returnRecordTypes } from '@/returns/records.tsx';
import { tripRecordTypes } from '@/trips/records.tsx';
import { registerTranslations } from '~/i18n/i18n.ts';
import { PLUGIN } from '~/orpc.ts';

registerTranslations();

const productPanel = () => import('@/products/ProductPanel.tsx');
const ProductTitle = lazy(async () => ({ default: (await productPanel()).ProductTitle }));
const ProductDetail = lazy(async () => ({ default: (await productPanel()).ProductDetail }));
const ProductActions = lazy(async () => ({ default: (await productPanel()).ProductActions }));
const ProductNew = lazy(async () => ({ default: (await productPanel()).ProductNew }));

const categoryPanel = () => import('@/products/CategoryPanel.tsx');
const CategoryTitle = lazy(async () => ({ default: (await categoryPanel()).CategoryTitle }));
const CategoryDetail = lazy(async () => ({ default: (await categoryPanel()).CategoryDetail }));
const CategoryActions = lazy(async () => ({ default: (await categoryPanel()).CategoryActions }));
const CategoryNew = lazy(async () => ({ default: (await categoryPanel()).CategoryNew }));

const panel = () => import('@/stock/StockDocumentPanel.tsx');
const Title = lazy(async () => ({ default: (await panel()).StockDocumentTitle }));
const Detail = lazy(async () => ({ default: (await panel()).StockDocumentDetail }));
const Actions = lazy(async () => ({ default: (await panel()).StockDocumentActions }));
const New = lazy(async () => ({ default: (await panel()).StockDocumentNew }));

const orderPanel = () => import('@/purchases/PurchaseOrderPanel.tsx');
const OrderTitle = lazy(async () => ({ default: (await orderPanel()).PurchaseOrderTitle }));
const OrderDetail = lazy(async () => ({ default: (await orderPanel()).PurchaseOrderDetail }));
const OrderActions = lazy(async () => ({ default: (await orderPanel()).PurchaseOrderActions }));
const OrderNew = lazy(async () => ({ default: (await orderPanel()).PurchaseOrderNew }));

const levelPanel = () => import('@/replenishment/StockLevelPanel.tsx');
const LevelTitle = lazy(async () => ({ default: (await levelPanel()).StockLevelTitle }));
const LevelDetail = lazy(async () => ({ default: (await levelPanel()).StockLevelDetail }));
const LevelActions = lazy(async () => ({ default: (await levelPanel()).StockLevelActions }));
const LevelNew = lazy(async () => ({ default: (await levelPanel()).StockLevelNew }));

const visitPanel = () => import('@/visits/VisitPanel.tsx');
const VisitTitle = lazy(async () => ({ default: (await visitPanel()).VisitTitle }));
const VisitDetail = lazy(async () => ({ default: (await visitPanel()).VisitDetail }));
const VisitActions = lazy(async () => ({ default: (await visitPanel()).VisitActions }));
const VisitNew = lazy(async () => ({ default: (await visitPanel()).VisitNew }));

const storePanel = () => import('@/b2b/StorePanel.tsx');
const StoreTitle = lazy(async () => ({ default: (await storePanel()).StoreTitle }));
const StoreDetail = lazy(async () => ({ default: (await storePanel()).StoreDetail }));
const StoreDecision = lazy(async () => ({ default: (await storePanel()).StoreDecision }));
const StoreActions = lazy(async () => ({ default: (await storePanel()).StoreActions }));
const StoreNew = lazy(async () => ({ default: (await storePanel()).StoreNew }));

const zonePanel = () => import('@/b2b/ZonePanel.tsx');
const ZoneTitle = lazy(async () => ({ default: (await zonePanel()).ZoneTitle }));
const ZoneDetail = lazy(async () => ({ default: (await zonePanel()).ZoneDetail }));
const ZoneActions = lazy(async () => ({ default: (await zonePanel()).ZoneActions }));
const ZoneNew = lazy(async () => ({ default: (await zonePanel()).ZoneNew }));

export const CONFIG: IUIConfig = {
  name: PLUGIN,
  path: PLUGIN,
  icon: IconBuildingStore,
  modules: [{ name: PLUGIN, path: PLUGIN, icon: IconBuildingStore }],
  settings: [
    { path: 'settings/b2b', label: 'B2B settings', icon: IconSettings },
    { path: 'settings/loyalty', label: 'Loyalty points', icon: IconStar },
    { path: 'settings/ebarimt', label: 'eBarimt', icon: IconFileInvoice },
    { path: 'settings/vehicles', label: 'Vehicles', icon: IconTruck },
  ],
  recordTypes: [
    ...contactRecordTypes,
    ...sellingRecordTypes,
    ...returnRecordTypes,
    ...loyaltyRecordTypes,
    ...creditRecordTypes,
    ...placeRecordTypes,
    ...repRecordTypes,
    ...tripRecordTypes,
    {
      contentType: PRODUCT_TYPE,
      title: 'Product',
      icon: IconPackage,
      detailPath: paths.product,
      Title: ProductTitle,
      Detail: ProductDetail,
      Actions: ProductActions,
      New: ProductNew,
    },
    {
      contentType: PRODUCT_CATEGORY_TYPE,
      title: 'Product category',
      icon: IconCategory,
      detailPath: paths.category,
      Title: CategoryTitle,
      Detail: CategoryDetail,
      Actions: CategoryActions,
      New: CategoryNew,
    },
    {
      contentType: STOCK_DOCUMENT_TYPE,
      title: 'Stock document',
      icon: IconFileInvoice,
      detailPath: paths.document,
      Title,
      Detail,
      Actions,
      New,
    },
    {
      contentType: PURCHASE_ORDER_TYPE,
      title: 'Purchase order',
      icon: IconTruck,
      detailPath: paths.purchaseOrder,
      Title: OrderTitle,
      Detail: OrderDetail,
      Actions: OrderActions,
      New: OrderNew,
    },
    {
      contentType: STOCK_LEVEL_TYPE,
      title: 'Reorder rule',
      icon: IconAdjustments,
      detailPath: paths.stockLevel,
      Title: LevelTitle,
      Detail: LevelDetail,
      Actions: LevelActions,
      New: LevelNew,
    },
    {
      contentType: STORE_VISIT_TYPE,
      title: 'Store visit',
      icon: IconMapPin,
      detailPath: paths.visit,
      Title: VisitTitle,
      Detail: VisitDetail,
      Actions: VisitActions,
      New: VisitNew,
    },
    {
      contentType: B2B_STORE_TYPE,
      title: 'B2B store',
      icon: IconBuildingStore,
      detailPath: paths.b2bStore,
      Title: StoreTitle,
      Detail: StoreDetail,
      Actions: StoreActions,
      New: StoreNew,
      tabs: [{ value: DECISION_TAB, label: 'Decision', icon: IconGavel, component: StoreDecision }],
    },
    {
      contentType: ZONE_TYPE,
      title: 'Distribution zone',
      icon: IconMap2,
      detailPath: paths.zone,
      Title: ZoneTitle,
      Detail: ZoneDetail,
      Actions: ZoneActions,
      New: ZoneNew,
    },
  ],
};
