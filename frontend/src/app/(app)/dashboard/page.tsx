'use client';

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { uiLocale } from '@/lib/i18n';
import { Card, PageHeader, Spinner, EmptyState } from '@/components/ui';

interface DashboardData {
  todaySales: number;
  todayOrdersCount: number;
  avgOrderValue: number;
  todayExpenses: number;
  weekSales: number;
  monthSales: number;
  monthExpenses: number;
  salesByDay: { date: string; total: number; orders: number }[];
  topProducts: { name: string; quantity: number }[];
  lowStockCount: number;
  lowStockItems: { name: string; unit: string; quantity: number }[];
}

function StatIcon({ path, tone }: { path: string; tone: string }) {
  return (
    <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}>
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
        <path strokeLinecap="round" strokeLinejoin="round" d={path} />
      </svg>
    </span>
  );
}

export default function DashboardPage() {
  const { t } = useTranslation();
  const [data, setData] = useState<DashboardData | null>(null);
  const [currency, setCurrency] = useState('EGP');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [dashboard, tenant] = await Promise.all([
          api.get<DashboardData>('/reports/dashboard'),
          api.get<{ currency: string }>('/tenants/me'),
        ]);
        setData(dashboard);
        setCurrency(tenant.currency || 'EGP');
      } catch (err) {
        setError(err instanceof Error ? err.message : t('dashboard.loadFailed'));
      }
    })();
  }, [t]);

  if (error) {
    return <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600 ring-1 ring-red-100">{error}</p>;
  }

  if (!data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const maxDayTotal = Math.max(...data.salesByDay.map((d) => d.total), 1);

  const stats = [
    {
      label: t('dashboard.todaySales'),
      value: formatMoney(data.todaySales, currency),
      tone: 'text-brand',
      icon: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
      iconTone: 'bg-brand/10 text-brand',
    },
    {
      label: t('dashboard.todayOrders'),
      value: String(data.todayOrdersCount),
      tone: 'text-slate-900',
      icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
      iconTone: 'bg-slate-100 text-slate-600',
    },
    {
      label: t('dashboard.avgOrderValue'),
      value: formatMoney(data.avgOrderValue, currency),
      tone: 'text-slate-900',
      icon: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6',
      iconTone: 'bg-slate-100 text-slate-600',
    },
    {
      label: t('dashboard.todayExpenses'),
      value: formatMoney(data.todayExpenses, currency),
      tone: 'text-red-600',
      icon: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z',
      iconTone: 'bg-red-50 text-red-600',
    },
    {
      label: t('dashboard.monthSales'),
      value: formatMoney(data.monthSales, currency),
      tone: 'text-slate-900',
      icon: 'M8 7v8m4-8v8m4-8v8M3 21h18M3 10h18M3 7l9-4 9 4',
      iconTone: 'bg-slate-100 text-slate-600',
    },
    {
      label: t('dashboard.lowStockItems'),
      value: String(data.lowStockCount),
      tone: data.lowStockCount > 0 ? 'text-amber-600' : 'text-slate-900',
      icon: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z',
      iconTone: data.lowStockCount > 0 ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-600',
    },
  ];

  return (
    <div>
      <PageHeader title={t('dashboard.title')} subtitle={t('dashboard.subtitle')} />

      <div className="stagger grid grid-cols-2 gap-4 lg:grid-cols-3">
        {stats.map((stat) => (
          <Card key={stat.label} className="group p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex items-start justify-between">
              <p className="text-sm font-medium text-slate-500">{stat.label}</p>
              <StatIcon path={stat.icon} tone={stat.iconTone} />
            </div>
            <p className={`mt-2 font-display text-2xl font-bold tracking-tight ${stat.tone}`}>{stat.value}</p>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid animate-fade-in-up gap-6 lg:grid-cols-3">
        {/* Sales — last 7 days */}
        <Card className="p-5 lg:col-span-2">
          <h2 className="mb-4 font-display font-semibold text-slate-900">{t('dashboard.salesLast7')}</h2>
          <div className="flex h-48 items-end gap-2">
            {data.salesByDay.map((day) => (
              <div key={day.date} className="group flex flex-1 flex-col items-center gap-1">
                <span className="text-xs font-medium text-slate-600 transition-colors group-hover:text-brand">
                  {day.total > 0 ? Math.round(day.total) : ''}
                </span>
                <div
                  className="accent-gradient w-full max-w-10 rounded-t-lg opacity-90 transition-all duration-300 group-hover:opacity-100"
                  style={{ height: `${Math.max(4, (day.total / maxDayTotal) * 100)}%` }}
                  title={`${day.date}: ${formatMoney(day.total, currency)} (${day.orders})`}
                />
                <span className="text-xs text-slate-400">
                  {new Date(day.date).toLocaleDateString(uiLocale(), { weekday: 'short' })}
                </span>
              </div>
            ))}
          </div>
        </Card>

        {/* Top products */}
        <Card className="p-5">
          <h2 className="mb-4 font-display font-semibold text-slate-900">{t('dashboard.topProducts')}</h2>
          {data.topProducts.length === 0 ? (
            <p className="text-sm text-slate-500">{t('dashboard.noSalesThisWeek')}</p>
          ) : (
            <ul className="space-y-2.5">
              {data.topProducts.map((product, index) => (
                <li key={product.name} className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2.5 text-slate-700">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-brand/10 text-xs font-bold text-brand">
                      {index + 1}
                    </span>
                    {product.name}
                  </span>
                  <span className="font-mono font-medium text-slate-900">{product.quantity}×</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Low stock */}
      <div className="mt-6 animate-fade-in-up">
        {data.lowStockItems.length > 0 ? (
          <Card className="p-5">
            <h2 className="mb-3 font-display font-semibold text-amber-700">{t('dashboard.lowStockTitle')}</h2>
            <ul className="flex flex-wrap gap-2">
              {data.lowStockItems.map((item) => (
                <li
                  key={item.name}
                  className="rounded-xl bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-700 ring-1 ring-amber-200/60"
                >
                  {item.name}: {item.quantity} {item.unit}
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          data.todayOrdersCount === 0 && (
            <EmptyState title={t('dashboard.noSalesToday')} hint={t('dashboard.noSalesTodayHint')} />
          )
        )}
      </div>
    </div>
  );
}