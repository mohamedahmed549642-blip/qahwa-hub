'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth-context';
import { Spinner } from './ui';
import { LanguageSwitcher } from './LanguageSwitcher';

interface NavItem {
  href: string;
  labelKey: string;
  icon: React.ReactNode;
  roles: ('OWNER' | 'MANAGER' | 'CASHIER' | 'KITCHEN')[];
}

function Icon({ path }: { path: string }) {
  return (
    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
      <path strokeLinecap="round" strokeLinejoin="round" d={path} />
    </svg>
  );
}

const navItems: NavItem[] = [
  {
    href: '/dashboard',
    labelKey: 'nav.dashboard',
    icon: <Icon path="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />,
    roles: ['OWNER', 'MANAGER'],
  },
  {
    href: '/pos',
    labelKey: 'nav.pos',
    icon: <Icon path="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />,
    roles: ['OWNER', 'MANAGER', 'CASHIER'],
  },
  {
    href: '/kitchen',
    labelKey: 'nav.kitchen',
    icon: <Icon path="M15 17h5l-1.4-2.8A2 2 0 0118 14.6V11a6 6 0 00-12 0v3.6c0 .7-.4 1.3-1 1.6L3.6 17H15zm0 0v1a3 3 0 11-6 0v-1h6z" />,
    roles: ['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN'],
  },
  {
    href: '/orders',
    labelKey: 'nav.orders',
    icon: <Icon path="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />,
    roles: ['OWNER', 'MANAGER', 'CASHIER'],
  },
  {
    href: '/payments',
    labelKey: 'nav.payments',
    icon: <Icon path="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3v-3a3 3 0 00-3-3H6a3 3 0 00-3 3v3a3 3 0 003 3z" />,
    roles: ['OWNER', 'MANAGER', 'CASHIER'],
  },
  {
    href: '/products',
    labelKey: 'nav.products',
    icon: <Icon path="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m0 0v10l8 4m0-4v4" />,
    roles: ['OWNER', 'MANAGER'],
  },
  {
    href: '/inventory',
    labelKey: 'nav.inventory',
    icon: <Icon path="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m0 0v10l8 4m0-4v4" />,
    roles: ['OWNER', 'MANAGER'],
  },
  {
    href: '/expenses',
    labelKey: 'nav.expenses',
    icon: <Icon path="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />,
    roles: ['OWNER', 'MANAGER'],
  },
  {
    href: '/employees',
    labelKey: 'nav.employees',
    icon: <Icon path="M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-1.13a4 4 0 10-4-4 4 4 0 004 4zm6-4a4 4 0 11-3-3.87" />,
    roles: ['OWNER'],
  },
  {
    href: '/settings',
    labelKey: 'nav.settings',
    icon: <Icon path="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />,
    roles: ['OWNER'],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { t, i18n } = useTranslation();
  const isRtl = (i18n.language ?? 'en').startsWith('ar');
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (!user) return null;

  const visibleItems = navItems.filter((item) => user.role && item.roles.includes(user.role));

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Sidebar — flips to the right edge in RTL.
          Direction classes are computed in JS (not `rtl:` variants) because Tailwind
          emits rtl: rules after responsive ones, so `rtl:translate-x-full` would
          override `lg:translate-x-0` and hide the sidebar on desktop in Arabic. */}
      <aside
        className={`fixed inset-y-0 z-40 w-60 transform bg-slate-900 text-white transition-transform duration-300 lg:static lg:translate-x-0 ${
          isRtl ? 'right-0' : 'left-0'
        } ${
          sidebarOpen ? 'translate-x-0' : isRtl ? 'translate-x-full' : '-translate-x-full'
        }`}
      >
        {/* Inverted-section texture: dot grid + accent glows */}
        <div className="dot-pattern pointer-events-none absolute inset-0" />
        <div className="accent-glow -top-16 start-[-20%] h-64 w-64" />
        <div className="accent-glow bottom-[-10%] end-[-30%] h-56 w-56 opacity-[0.08]" />

        <div className="relative flex h-16 items-center gap-2.5 px-5">
          <img src="/icon.svg" alt="Qahwa Hub" className="h-9 w-9 rounded-xl shadow-accent" />
          <span className="font-display text-lg font-bold tracking-tight">Qahwa Hub</span>
        </div>
        <nav className="relative mt-2 space-y-1 px-3">
          {visibleItems.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ${
                  active
                    ? 'accent-gradient text-white shadow-accent'
                    : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className={`transition-transform duration-200 ${active ? '' : 'group-hover:scale-110'}`}>
                  {item.icon}
                </span>
                {t(item.labelKey)}
              </Link>
            );
          })}
        </nav>
        <div className="absolute bottom-0 w-full border-t border-white/10 p-4 text-xs text-slate-500">
          {user.businessName}
        </div>
      </aside>

      {/* Overlay for mobile sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-sm lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Main area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 bg-white/80 px-4 backdrop-blur-md lg:px-6">
          <div className="flex items-center gap-3">
            <button
              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 lg:hidden"
              onClick={() => setSidebarOpen((open) => !open)}
              aria-label={t('common.close')}
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <div>
              <p className="font-display text-sm font-semibold text-slate-900">{user.businessName}</p>
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <span className="inline-block h-1.5 w-1.5 animate-pulse-dot rounded-full bg-emerald-500" />
                {user.fullName} · {user.role ? t(`roles.${user.role}`) : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            <button
              onClick={() => {
                logout();
                router.replace('/login');
              }}
              className="rounded-xl px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100"
            >
              {t('common.signOut')}
            </button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}