import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import enCommon from './common.en.json';
import mnCommon from './common.mn.json';
import enUi from './ui.en.json';
import mnUi from './ui.mn.json';
import enViews from './views.en.json';
import mnViews from './views.mn.json';

export const i18n = createInstance();

void i18n.use(initReactI18next).init({
  initAsync: false,
  lng: 'mn',
  fallbackLng: 'en',
  ns: ['common', 'ui', 'views'],
  defaultNS: 'common',
  fallbackNS: 'common',
  resources: {
    en: { common: enCommon, ui: enUi, views: enViews },
    mn: { common: mnCommon, ui: mnUi, views: mnViews },
  },
  interpolation: { escapeValue: false },
});
