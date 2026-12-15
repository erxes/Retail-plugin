import { useLiveOrders } from '@/hooks/useLiveOrders';
import { Header } from '@/modules/header/Header';
import { CartAuditSync } from '@/modules/logs/CartAuditSync';
import { CheckoutDialog } from '@/modules/payment/CheckoutDialog';
import { BarcodeListener } from '@/modules/products/BarcodeListener';
import { ProductsContainer } from '@/modules/products/ProductsContainer';
import { SalesWorkspace } from './SalesWorkspace';

export const IndexPage = () => {
  useLiveOrders();

  return (
    <BarcodeListener>
      <Header />
      <SalesWorkspace>
        <ProductsContainer />
      </SalesWorkspace>
      <CheckoutDialog />
      <CartAuditSync />
    </BarcodeListener>
  );
};
