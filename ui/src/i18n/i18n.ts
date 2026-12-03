import { getI18n } from 'react-i18next';
import mn from './mn.json';

export const registerTranslations = () => {
  getI18n().addResourceBundle('mn', 'retail', mn, true, true);
};
