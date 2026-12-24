import { Button } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useOpenOrder } from '@/modules/orders/ActiveOrders';
import { configAtom } from '@/store/config.store';

const FALLBACK = '/logo-dark.png';

export const HeaderLogo = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { choose, dialog } = useOpenOrder();
  const config = useAtomValue(configAtom);
  const [failed, setFailed] = useState<string>();
  const logo = config?.pos.uiOptions.logo;
  const onTill = pathname === '/';

  return (
    <div className="hidden flex-none navigation-collapsed:block max-sm:navigation-collapsed:hidden">
      <Button
        variant="ghost"
        aria-label={onTill ? 'Шинэ захиалга' : 'Касс руу буцах'}
        onClick={() => (onTill ? choose(null) : void navigate('/'))}
      >
        <img
          alt=""
          src={logo && logo !== failed ? logo : FALLBACK}
          onError={() => setFailed(logo)}
          className="h-5 w-auto min-w-18 object-contain"
        />
      </Button>
      {dialog}
    </div>
  );
};
