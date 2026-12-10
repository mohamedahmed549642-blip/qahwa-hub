'use client';

/**
 * i18n setup: English + Arabic with RTL support.
 * - Language preference persists in localStorage (`wassally_lang`).
 * - <html lang/dir> stay in sync so Arabic flips the whole layout to RTL.
 * - Dates format with the active locale; money/quantities stay in Western digits
 *   (standard for POS displays in Egypt).
 */
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from './en';
import { ar } from './ar';

export const LANG_KEY = 'wassally_lang';
export type Lang = 'en' | 'ar';

function readInitialLang(): Lang {
  if (typeof window === 'undefined') return 'en';
  try {
    return localStorage.getItem(LANG_KEY) === 'ar' ? 'ar' : 'en';
  } catch {
    return 'en';
  }
}

if (!i18next.isInitialized) {
  i18next.use(initReactI18next).init({
    resources: {
      en: { translation: en },
      ar: { translation: ar },
    },
    lng: readInitialLang(),
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  });
}

function applyDocumentLang(lang: string) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

/** Switch language, persist the choice, and flip the document direction. */
export function setLanguage(lang: Lang) {
  i18next.changeLanguage(lang);
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Storage may be unavailable (private mode) — language still switches for the session
  }
  applyDocumentLang(lang);
}

export function currentLanguage(): Lang {
  return i18next.language === 'ar' ? 'ar' : 'en';
}

/** Locale used for date formatting (month names, weekdays). */
export function uiLocale(): string {
  return currentLanguage() === 'ar' ? 'ar-EG' : 'en-US';
}

// Keep <html> attributes in sync — on load and on every language change
applyDocumentLang(currentLanguage());
i18next.on('languageChanged', (lng) => applyDocumentLang(lng));

export default i18next;