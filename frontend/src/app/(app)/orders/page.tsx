'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDateTime, formatMoney } from '@/lib/format';
import { Badge, Button, Card, Modal, PageHeader, Spinner, tableClasses } from '@/components/ui';

interface OrderRow {
  id: string;
  orderNumber: number;
  tableNumber: number | null;
  status: string;
  total: number;
  itemCount: number;
  cashierName: string | null;
  paid: boolean;
  createdAt: string;
}

interface OrderDetail {
  id: string;
  orderNumber: number;
  tableNumber: number | null;
  status: string;
  subtotal: number;
  discount: number;
  total: number;
  note: string | null;
  customerName: string | null;
  createdAt: string;
  cashierName: string | null;
  payment: {
    method: string;
    amount: number;
    cashReceived: number | null;
    changeGiven: number | null;
  } | null;
  items: { productName: string; optionsText: string | null; unitPrice: number; quantity: number; lineTotal: number }[];
}

type Range = 'today' | 'week' | 'month' | 'all';

const PAGE_SIZE = 20;

const statusTones: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = {
  COMPLETED: 'success',
  OPEN: 'warning',
  REFUNDED: 'danger',
  CANCELED: 'neutral',
};

function rangeToDates(range: Range): { from?: string; to?: string } {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === 'today') return { from: todayStart.toISOString() };
  if (range === 'week') return { from: new Date(todayStart.getTime() - 6 * 86400000).toISOString() };
  if (range === 'month') return { from: new Date(todayStart.getTime() - 29 * 86400000).toISOString() };
  return {};
}

export default function OrdersPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const canRefund = user?.role === 'OWNER' || user?.role === 'MANAGER';

  const [range, setRange] = useState<Range>('week');
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState<OrderRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [currency, setCurrency] = useState('EGP');
  const [selected, setSelected] = useState<OrderDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { from, to } = rangeToDates(range);
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    params.set('page', String(page));
    try {
      const data = await api.get<{ orders: OrderRow[]; total: number }>(`/orders?${params.toString()}`);
      setOrders(data.orders);
      setTotal(data.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('orders.loadFailed'));
    }
  }, [range, page, t]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api.get<{ currency: string }>('/tenants/me').then((tenant) => setCurrency(tenant.currency || 'EGP')).catch(() => {});
  }, []);

  async function openOrder(id: string) {
    try {
      setSelected(await api.get<OrderDetail>(`/orders/${id}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('orders.loadOrderFailed'));
    }
  }

  async function refundOrder(id: string) {
    if (!confirm(t('orders.refundConfirm'))) return;
    try {
      await api.post(`/orders/${id}/refund`);
      setSelected(null);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : t('orders.refundFailed'));
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const ranges: { key: Range; label: string }[] = [
    { key: 'today', label: t('orders.today') },
    { key: 'week', label: t('orders.last7') },
    { key: 'month', label: t('orders.last30') },
    { key: 'all', label: t('orders.all') },
  ];

  return (
    <div>
      <PageHeader title={t('orders.title')} subtitle={t('orders.orderCount', { count: total })} />

      <div className="mb-4 flex flex-wrap gap-2">
        {ranges.map((r) => (
          <button
            key={r.key}
            onClick={() => {
              setRange(r.key);
              setPage(1);
            }}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${
              range === r.key ? 'bg-brand text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {error && <p className="mb-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>}

      <Card>
        {orders === null ? (
          <div className="flex h-48 items-center justify-center">
            <Spinner />
          </div>
        ) : orders.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">{t('orders.noOrders')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClasses.table}>
              <thead>
                <tr>
                  <th className={tableClasses.th}>{t('orders.order')}</th>
                  <th className={tableClasses.th}>{t('pos.table')}</th>
                  <th className={tableClasses.th}>{t('orders.time')}</th>
                  <th className={tableClasses.th}>{t('orders.items')}</th>
                  <th className={tableClasses.th}>{t('orders.cashier')}</th>
                  <th className={tableClasses.th}>{t('common.total')}</th>
                  <th className={tableClasses.th}>{t('orders.status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order) => (
                  <tr key={order.id} className="cursor-pointer hover:bg-slate-50" onClick={() => openOrder(order.id)}>
                    <td className={`${tableClasses.td} font-semibold`}>#{order.orderNumber}</td>
                    <td className={tableClasses.td}>
                      {order.tableNumber ? t('pos.tableN', { number: order.tableNumber }) : '—'}
                    </td>
                    <td className={tableClasses.td}>{formatDateTime(order.createdAt)}</td>
                    <td className={tableClasses.td}>{order.itemCount}</td>
                    <td className={tableClasses.td}>{order.cashierName ?? '—'}</td>
                    <td className={`${tableClasses.td} font-semibold`}>{formatMoney(order.total, currency)}</td>
                    <td className={tableClasses.td}>
                      <span className="inline-flex items-center gap-1.5">
                        <Badge tone={statusTones[order.status] ?? 'neutral'}>{order.status}</Badge>
                        {order.status === 'COMPLETED' && !order.paid && (
                          <Badge tone="warning">{t('orders.unpaid')}</Badge>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            {t('orders.previous')}
          </Button>
          <span className="text-sm text-slate-600">
            {t('orders.pageOf', { page, total: totalPages })}
          </span>
          <Button variant="secondary" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            {t('orders.next')}
          </Button>
        </div>
      )}

      <Modal
        open={selected !== null}
        title={t('pos.orderNumber', { number: selected?.orderNumber ?? '' })}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div>
            <p className="mb-1 text-sm text-slate-500">{formatDateTime(selected.createdAt)}</p>
            {selected.tableNumber != null && (
              <p className="mb-1 text-sm text-slate-500">{t('pos.tableN', { number: selected.tableNumber })}</p>
            )}
            <p className="mb-4 text-sm text-slate-500">{t('orders.servedBy', { name: selected.cashierName ?? '—' })}</p>
            {selected.customerName && (
              <p className="mb-4 text-sm font-medium text-amber-600">
                {t('receipt.customer', { name: selected.customerName })} — {t('orders.unpaid')}
              </p>
            )}

            <div className="space-y-2">
              {selected.items.map((item, index) => (
                <div key={index}>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-700">{item.quantity}× {item.productName}</span>
                    <span className="font-medium">{formatMoney(item.lineTotal, currency)}</span>
                  </div>
                  {item.optionsText && <p className="text-xs text-slate-400">{item.optionsText}</p>}
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-1 border-t border-slate-200 pt-3 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>{t('common.subtotal')}</span>
                <span>{formatMoney(selected.subtotal, currency)}</span>
              </div>
              {selected.discount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>{t('common.discount')}</span>
                  <span>−{formatMoney(selected.discount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-slate-900">
                <span>{t('common.total')}</span>
                <span>{formatMoney(selected.total, currency)}</span>
              </div>
              {selected.payment ? (
                <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
                  <div className="flex justify-between text-slate-600">
                    <span>{t('receipt.paidCash')}</span>
                    <span>{formatMoney(selected.payment.amount, currency)}</span>
                  </div>
                  {selected.payment.cashReceived != null && (
                    <div className="flex justify-between text-slate-500">
                      <span>{t('receipt.cashReceived')}</span>
                      <span>{formatMoney(selected.payment.cashReceived, currency)}</span>
                    </div>
                  )}
                  {selected.payment.changeGiven != null && selected.payment.changeGiven > 0 && (
                    <div className="flex justify-between text-slate-500">
                      <span>{t('receipt.change')}</span>
                      <span>{formatMoney(selected.payment.changeGiven, currency)}</span>
                    </div>
                  )}
                </div>
              ) : selected.status === 'COMPLETED' ? (
                <p className="mt-2 text-end text-sm font-semibold text-amber-600">{t('orders.unpaid')}</p>
              ) : null}
            </div>

            {selected.note && (
              <p className="mt-3 text-sm italic text-slate-500">{t('receipt.note', { note: selected.note })}</p>
            )}

            <div className="mt-5 flex gap-3">
              <Link href={`/receipt/${selected.id}`} className="flex-1">
                <Button variant="secondary" className="w-full">{t('orders.receipt')}</Button>
              </Link>
              {canRefund && selected.status === 'COMPLETED' && (
                <Button variant="danger" className="flex-1" onClick={() => refundOrder(selected.id)}>
                  {t('orders.refund')}
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}