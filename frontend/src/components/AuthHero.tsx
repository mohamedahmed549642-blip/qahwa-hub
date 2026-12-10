'use client';

import { useTranslation } from 'react-i18next';

/** Split-screen marketing panel for the auth pages — inverted dark section with dot
    pattern, accent glows, feature list and a floating decorative card. Hidden on
    small screens so the form stays the focus there. */
export function AuthHero() {
  const { t } = useTranslation();

  const features = [
    { icon: 'M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z', label: t('auth.heroFeaturePos') },
    { icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m0 0v10l8 4m0-4v4', label: t('auth.heroFeatureInventory') },
    { icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z', label: t('auth.heroFeatureReports') },
  ];

  return (
    <div className="relative hidden overflow-hidden bg-slate-900 lg:flex lg:w-[45%] lg:flex-col lg:justify-between xl:w-[42%]">
      {/* Textures: dot grid + radial accent glows */}
      <div className="dot-pattern pointer-events-none absolute inset-0" />
      <div className="accent-glow -top-24 start-[-15%] h-80 w-80 opacity-[0.08]" />
      <div className="accent-glow bottom-[-15%] end-[-20%] h-72 w-72 opacity-[0.1]" />

      <div className="relative z-10 flex h-16 items-center gap-2.5 px-8">
        <div className="accent-gradient flex h-9 w-9 items-center justify-center rounded-xl text-base font-extrabold text-white shadow-accent">
          W
        </div>
        <span className="font-display text-lg font-bold tracking-tight text-white">Wassally</span>
      </div>

      <div className="relative z-10 animate-fade-in-up px-8">
        <h2 className="font-display text-4xl font-bold leading-tight tracking-tight text-white">
          {t('auth.heroTitle')}
        </h2>
        <p className="mt-4 max-w-md text-base leading-relaxed text-slate-400">
          {t('auth.heroSubtitle')}
        </p>

        <ul className="stagger mt-8 space-y-3.5">
          {features.map((feature) => (
            <li key={feature.label} className="flex items-center gap-3 text-sm text-slate-300">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-brand-light">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
                  <path strokeLinecap="round" strokeLinejoin="round" d={feature.icon} />
                </svg>
              </span>
              {feature.label}
            </li>
          ))}
        </ul>
      </div>

      {/* Floating decorative card — a glimpse of the product */}
      <div className="relative z-10 px-8 pb-10">
        <div className="animate-float rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-brand-light">
              POS
            </p>
            <span className="flex items-center gap-1.5 text-xs text-slate-400">
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-emerald-400" />
              Table 12 · open
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {['Latte — Full fat, Caramel', 'Espresso ×2'].map((line, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-xs text-slate-300">
                <span className="truncate">{line}</span>
                <span className="font-mono text-slate-400">{i === 0 ? '65.00' : '60.00'}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3">
            <span className="text-xs text-slate-400">Total</span>
            <span className="font-mono text-sm font-semibold text-white">125.00</span>
          </div>
        </div>
      </div>
    </div>
  );
}