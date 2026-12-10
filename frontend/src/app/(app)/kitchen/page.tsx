'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { Button, Card, Spinner } from '@/components/ui';

interface KitchenItem {
  productName: string;
  optionsText: string | null;
  quantity: number;
}

interface KitchenTicket {
  id: string;
  orderNumber: number;
  tableNumber: number | null;
  status: string;
  kitchenStatus: 'PENDING' | 'READY';
  note: string | null;
  itemCount: number;
  createdAt: string;
  kitchenUpdatedAt: string;
  items: KitchenItem[];
}

/** "42s" / "8m" / "1h 05m" — time since the ticket entered the queue. */
function formatElapsed(from: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - new Date(from).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

/** Waiting-time urgency: calm < 5m, warm 5-15m, hot > 15m. */
function urgencyClass(elapsedMs: number): string {
  if (elapsedMs > 15 * 60 * 1000) return 'bg-red-500/10 text-red-600';
  if (elapsedMs > 5 * 60 * 1000) return 'bg-amber-500/10 text-amber-600';
  return 'bg-emerald-500/10 text-emerald-600';
}

export default function KitchenPage() {
  const { t } = useTranslation();

  const [data, setData] = useState<{ pending: KitchenTicket[]; ready: KitchenTicket[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const refresh = useCallback(async () => {
    try {
      setData(await api.get<{ pending: KitchenTicket[]; ready: KitchenTicket[] }>('/orders/kitchen'));
      setError(null);
    } catch {
      // Keep the last tickets on screen; the next poll retries.
    }
  }, []);

  // Poll the kitchen queue every 5s + tick elapsed times.
  useEffect(() => {
    refresh();
    const queueTimer = setInterval(refresh, 5000);
    const tickTimer = setInterval(() => setNow(Date.now()), 5000);
    return () => {
      clearInterval(queueTimer);
      clearInterval(tickTimer);
    };
  }, [refresh]);

  async function markReady(ticket: KitchenTicket) {
    setBusyId(ticket.id);
    try {
      await api.post(`/orders/${ticket.id}/ready`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('kitchen.title'));
    } finally {
      setBusyId(null);
    }
  }

  if (!data) {
    return (
      <div className="flex h-64 items-center justify-center">
        {error ? <p className="text-sm text-red-600">{error}</p> : <Spinner />}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">{t('kitchen.title')}</h1>
          <p className="text-sm text-slate-500">
            {t('kitchen.pendingTitle')} · {t('pos.tabItems', { count: data.pending.length })}
          </p>
        </div>
        <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-600">
          <span className="inline-block h-2 w-2 animate-pulse-dot rounded-full bg-emerald-500" />
          {t('kitchen.live')}
        </span>
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>
      )}

      {/* Pending tickets — oldest first */}
      {data.pending.length === 0 ? (
        <Card className="flex h-48 items-center justify-center p-8 text-center text-sm text-slate-400">
          {t('kitchen.noPending')}
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {data.pending.map((ticket) => {
            const elapsedMs = now - new Date(ticket.kitchenUpdatedAt).getTime();
            return (
              <Card
                key={ticket.id}
                className="flex flex-col border-t-4 border-t-amber-400 p-4 shadow-sm"
              >
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-lg font-bold text-slate-900">
                      {t('pos.orderNumber', { number: ticket.orderNumber })}
                    </p>
                    <span className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                      {ticket.tableNumber != null ? (
                        <>
                          <TableIcon className="h-3.5 w-3.5" />
                          {t('kitchen.tableLabel', { number: ticket.tableNumber })}
                        </>
                      ) : (
                        t('kitchen.takeaway')
                      )}
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${urgencyClass(elapsedMs)}`}
                  >
                    {formatElapsed(ticket.kitchenUpdatedAt, now)}
                  </span>
                </div>

                <ul className="mb-3 flex-1 space-y-1.5">
                  {ticket.items.map((item, idx) => (
                    <li key={idx} className="flex items-baseline gap-2 text-sm">
                      <span className="font-bold text-brand-dark">{item.quantity}×</span>
                      <span className="font-medium text-slate-800">{item.productName}</span>
                      {item.optionsText && (
                        <span className="truncate text-xs text-slate-400">{item.optionsText}</span>
                      )}
                    </li>
                  ))}
                </ul>

                {ticket.note && (
                  <p className="mb-3 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-700">
                    {t('kitchen.orderNote')}: {ticket.note}
                  </p>
                )}

                <Button
                  disabled={busyId === ticket.id}
                  onClick={() => markReady(ticket)}
                  className="w-full"
                >
                  {busyId === ticket.id ? '…' : t('kitchen.markReady')}
                </Button>
              </Card>
            );
          })}
        </div>
      )}

      {/* Served recently — dimmed */}
      {data.ready.length > 0 && (
        <div>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">
            {t('kitchen.readyTitle')}
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {data.ready.map((ticket) => (
              <Card key={ticket.id} className="flex flex-col p-3 opacity-60">
                <div className="mb-1 flex items-center justify-between">
                  <p className="text-sm font-semibold text-slate-600">
                    {t('pos.orderNumber', { number: ticket.orderNumber })}
                  </p>
                  <span className="text-xs font-medium tabular-nums text-slate-400">
                    {formatElapsed(ticket.kitchenUpdatedAt, now)}
                  </span>
                </div>
                <p className="mb-1 text-xs text-slate-400">
                  {ticket.tableNumber != null
                    ? t('kitchen.tableLabel', { number: ticket.tableNumber })
                    : t('kitchen.takeaway')}
                </p>
                <ul className="space-y-0.5">
                  {ticket.items.map((item, idx) => (
                    <li key={idx} className="text-xs text-slate-500">
                      {item.quantity}× {item.productName}
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TableIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
      <ellipse cx="12" cy="6" rx="8" ry="3" />
      <path strokeLinecap="round" d="M5 7.5 4 20M19 7.5 20 20M12 9v11" />
    </svg>
  );
}