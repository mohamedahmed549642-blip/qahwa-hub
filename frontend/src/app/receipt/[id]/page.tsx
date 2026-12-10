'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { uiLocale } from '@/lib/i18n';
import { Spinner } from '@/components/ui';

interface OrderItem {
  productName: string;
  optionsText: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

interface Order {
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
  items: OrderItem[];
}

interface Tenant {
  businessName: string;
  currency: string;
  phone: string | null;
  address: string | null;
  receiptFooter: string | null;
}

export default function ReceiptPage() {
  const { t } = useTranslation();
  const params = useParams<{ id: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [orderData, tenantData] = await Promise.all([
          api.get<Order>(`/orders/${params.id}`),
          api.get<Tenant>('/tenants/me'),
        ]);
        setOrder(orderData);
        setTenant(tenantData);
      } catch (err) {
        setError(err instanceof Error ? err.message : t('receipt.loadFailed'));
      }
    })();
  }, [params.id, t]);

  if (error) {
    return <p className="m-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>;
  }

  if (!order || !tenant) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const currency = tenant.currency || 'EGP';

  return (
    <div className="min-h-screen bg-slate-100 py-8">
      {/* Receipt — this block is what gets printed (see globals.css) */}
      <div id="receipt" className="mx-auto w-80 bg-white p-5 font-mono text-sm text-slate-900 shadow-lg">
        <div className="text-center">
          <p className="text-base font-bold">{tenant.businessName}</p>
          {tenant.address && <p className="mt-0.5 text-xs">{tenant.address}</p>}
          {tenant.phone && <p className="text-xs">{tenant.phone}</p>}
        </div>

        <div className="my-3 border-t border-dashed border-slate-400" />

        <div className="flex justify-between text-xs">
          <span>{t('receipt.orderNumber', { number: order.orderNumber })}</span>
          <span>
            {new Date(order.createdAt).toLocaleString(uiLocale(), { dateStyle: 'short', timeStyle: 'short' })}
          </span>
        </div>
        {order.tableNumber != null && (
          <p className="mt-1 text-xs font-bold">{t('pos.tableN', { number: order.tableNumber })}</p>
        )}
        {order.customerName && (
          <p className="mt-1 text-xs font-bold">{t('receipt.customer', { name: order.customerName })}</p>
        )}
        {order.cashierName && <p className="text-xs">{t('receipt.servedBy', { name: order.cashierName })}</p>}

        <div className="my-3 border-t border-dashed border-slate-400" />

        <table className="w-full">
          <tbody>
            {order.items.map((item, index) => (
              <tr key={index}>
                <td className="py-0.5">
                  {item.quantity}× {item.productName}
                  {item.optionsText && (
                    <span className="block text-[10px] text-slate-500">{item.optionsText}</span>
                  )}
                </td>
                <td className="py-0.5 text-end">{item.lineTotal.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="my-3 border-t border-dashed border-slate-400" />

        <div className="space-y-1">
          <div className="flex justify-between">
            <span>{t('common.subtotal')}</span>
            <span>{order.subtotal.toFixed(2)}</span>
          </div>
          {order.discount > 0 && (
            <div className="flex justify-between">
              <span>{t('common.discount')}</span>
              <span>-{order.discount.toFixed(2)}</span>
            </div>
          )}
          <div className="flex justify-between text-base font-bold">
            <span>{t('common.total')}</span>
            <span>{formatMoney(order.total, currency)}</span>
          </div>
          {order.payment ? (
            <>
              <div className="flex justify-between">
                <span>{t('receipt.paidCash')}</span>
                <span>{order.payment.amount.toFixed(2)}</span>
              </div>
              {order.payment.cashReceived != null && (
                <div className="flex justify-between">
                  <span>{t('receipt.cashReceived')}</span>
                  <span>{order.payment.cashReceived.toFixed(2)}</span>
                </div>
              )}
              {order.payment.changeGiven != null && order.payment.changeGiven > 0 && (
                <div className="flex justify-between">
                  <span>{t('receipt.change')}</span>
                  <span>{order.payment.changeGiven.toFixed(2)}</span>
                </div>
              )}
            </>
          ) : order.status === 'COMPLETED' ? (
            <p className="text-center font-bold">{t('receipt.unpaid')}</p>
          ) : null}
        </div>

        {order.note && <p className="mt-2 text-xs italic">{t('receipt.note', { note: order.note })}</p>}
        {order.status === 'REFUNDED' && <p className="mt-2 text-center font-bold">{t('receipt.refunded')}</p>}
        {order.status === 'OPEN' && <p className="mt-2 text-center font-bold">{t('receipt.openTabStatus')}</p>}

        <div className="my-3 border-t border-dashed border-slate-400" />

        <p className="text-center text-xs">{tenant.receiptFooter || t('receipt.thankYou')}</p>
        <p className="mt-1 text-center text-[10px]">{t('receipt.poweredBy')}</p>
      </div>

      <div className="mx-auto mt-6 w-80">
        <button
          onClick={() => window.print()}
          className="w-full rounded-lg bg-brand py-3 font-medium text-white hover:bg-brand-dark"
        >
          {t('receipt.printReceipt')}
        </button>
      </div>
    </div>
  );
}