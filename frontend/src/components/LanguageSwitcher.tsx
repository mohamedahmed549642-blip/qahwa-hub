'use client';

import { useTranslation } from 'react-i18next';
import { setLanguage } from '@/lib/i18n';

/** Compact EN | عربي pill toggle. Re-renders automatically on language change. */
export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { i18n } = useTranslation();
  const active = i18n.language === 'ar' ? 'ar' : 'en';

  const btn = (lang: 'en' | 'ar', label: string) => (
    <button
      type="button"
      onClick={() => setLanguage(lang)}
      className={
        active === lang
          ? 'bg-brand px-2.5 py-1 text-white'
          : 'px-2.5 py-1 text-slate-600 hover:bg-slate-50'
      }
    >
      {label}
    </button>
  );

  return (
    <div
      className={`inline-flex overflow-hidden rounded-lg border border-slate-200 bg-white text-xs font-medium ${className}`}
      role="group"
      aria-label="Language"
    >
      {btn('en', 'EN')}
      {btn('ar', 'عربي')}
    </div>
  );
}