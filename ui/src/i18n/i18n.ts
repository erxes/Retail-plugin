import { getI18n } from 'react-i18next';
import mn from './mn.json';
import mnConfig from './mn/config.json';
import mnContacts from './mn/contacts.json';
import mnLoyalty from './mn/loyalty.json';
import mnPos from './mn/pos.json';
import mnSelling from './mn/selling.json';

export const registerTranslations = () => {
  getI18n().addResourceBundle(
    'mn',
    'retail',
    { ...mn, ...mnConfig, ...mnContacts, ...mnSelling, ...mnLoyalty, ...mnPos },
    true,
    true,
  );
};
