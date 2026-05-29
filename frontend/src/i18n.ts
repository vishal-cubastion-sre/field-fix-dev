import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en/translation.json';
import de from './locales/de/translation.json';
import es from './locales/es/translation.json';
import it from './locales/it/translation.json';
import fr from './locales/fr/translation.json';
const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('language') : null;
const supported = ['en', 'de', 'es', 'it', 'fr'];
const lng = stored && supported.includes(stored) ? stored : 'en';

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    de: { translation: de },
    es: { translation: es },
    it: { translation: it },
    fr: { translation: fr },
  },
  lng,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export default i18n;
