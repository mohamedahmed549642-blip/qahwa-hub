'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { uiLocale } from '@/lib/i18n';
import { Badge, Button, Card, Input, Modal, Spinner } from '@/components/ui';

/** Row from GET /orders/unpaid — completed orders with no payment yet. */
interface UnpaidOrder {
  id: string;
  orderNumber: number;
  tableNumber: number | null;
  customerName: string | null;
  total: number;
  itemCount: number;
  cashierName: string | null;
  createdAt: string;
}

export default function PaymentsPage() {
  const { t } = useTranslation();
  const [orders, setOrders] = useState<UnpaidOrder[] | null>(null);
  const [currency, setCurrency] = useState('EGP');
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState<UnpaidOrder | null>(null);
  const [cashReceived, setCashReceived] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setOrders(await api.get<UnpaidOrder[]>('/orders/unpaid'));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('payments.loadFailed'));
    }
  }, [t]);

  useEffect(() => {
    load();
    api
      .get<{ currency: string }>('/tenants/me')
      .then((tenant) => setCurrency(tenant.currency || 'EGP'))
      .catch(() => {});
  }, [load]);

  const outstanding = (orders ?? []).reduce((sum, o) => sum + o.total, 0);

  // Cash calculator for the record-payment modal
  const cashValueNum = Number(cashReceived) || 0;
  const payTotal = paying?.total ?? 0;
  const change = Math.round((cashValueNum - payTotal) * 100) / 100;
  const short = cashValueNum > 0 && change < 0;

  async function confirmPay() {
    if (!paying) return;
    setBusy(true);
    try {
      await api.post(`/orders/${paying.id}/pay`, cashValueNum > 0 ? { cashReceived: cashValueNum } : {});
      setPaying(null);
      setCashReceived('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('payments.loadFailed'));
    } finally {
      setBusy(false);
    }
  }

  if (!orders) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            {t('payments.title')}
          </h1>
          <p className="mt-1 text-sm text-slate-500">{t('payments.subtitle')}</p>
        </div>
        {orders.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5">
            <p className="text-xs font-medium uppercase tracking-wide text-amber-600">
              {t('payments.outstanding')}
            </p>
            <p className="font-display text-xl font-bold text-amber-700">
              {formatMoney(outstanding, currency)}
            </p>
          </div>
        )}
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>
      )}

      <Card className="p-0">
        {orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100">
              <svg className="h-8 w-8 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-sm font-medium text-slate-600">{t('payments.empty')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-start text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3 text-start font-semibold">{t('common.order')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t('payments.customer')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t('common.total')}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t('common.date')}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      #{order.orderNumber}
                      <span className="ms-2 text-xs font-normal text-slate-500">
                        {order.tableNumber != null
                          ? t('pos.tableN', { number: order.tableNumber })
                          : t('payments.takeaway')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {order.customerName ?? (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatMoney(order.total, currency)}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {new Date(order.createdAt).toLocaleString(uiLocale(), {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <Link
                          href={`/receipt/${order.id}`}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:border-brand hover:text-brand-dark"
                        >
                          {t('payments.printBill')}
                        </Link>
                        <Button
                          className="py-1.5"
                          onClick={() => {
                            setPaying(order);
                            setCashReceived('');
                          }}
                        >
                          {t('payments.recordPayment')}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Record payment modal */}
      <Modal
        open={paying !== null}
        title={t('payments.payTitle')}
        onClose={() => {
          setPaying(null);
          setCashReceived('');
        }}
      >
        {paying && (
          <div>
            <p className="mb-3 text-sm text-slate-500">
              #{paying.orderNumber}
              {paying.customerName ? ` — ${paying.customerName}` : ''}
            </p>
            <div className="mb-4 flex justify-between text-lg font-bold text-slate-900">
              <span>{t('common.total')}</span>
              <span>{formatMoney(paying.total, currency)}</span>
            </div>
            <Input
              label={t('pos.cashReceived')}
              type="number"
              min={0}
              value={cashReceived}
              onChange={(e) => setCashReceived(e.target.value)}
              placeholder={paying.total.toFixed(2)}
            />
            {cashValueNum > 0 && (
              <p
                className={`mt-2 text-sm font-semibold ${short ? 'text-red-600' : 'text-emerald-600'}`}
              >
                {short ? t('pos.notEnoughCash') : `${t('pos.change')}: ${formatMoney(change, currency)}`}
              </p>
            )}
            <Button
              className="mt-4 w-full py-3 text-base"
              disabled={busy || short}
              onClick={confirmPay}
            >
              {busy ? t('pos.processing') : t('payments.recordPayment')}
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}