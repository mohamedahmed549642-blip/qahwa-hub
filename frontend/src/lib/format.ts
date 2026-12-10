import i18n, { uiLocale } from './i18n';

/** Money stays in Western digits (POS convention); currency code appended. */
export function formatMoney(amount: number, currency = 'EGP'): string {
  const value = Number.isFinite(amount) ? amount : 0;
  return `${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

export function formatQuantity(quantity: number): string {
  const value = Number.isFinite(quantity) ? quantity : 0;
  return value.toLocaleString('en-US', { maximumFractionDigits: 3 });
}

/** Dates follow the active UI language (English or Arabic month/weekday names). */
export function formatDateTime(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return date.toLocaleString(uiLocale(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return date.toLocaleDateString(uiLocale(), { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatTime(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  return date.toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' });
}

/** "Today", "Yesterday", or a short date — translated — used in lists. */
export function formatDayLabel(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const today = new Date();
  const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (isSameDay(date, today)) return i18n.t('common.today');
  const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
  if (isSameDay(date, yesterday)) return i18n.t('common.yesterday');
  return formatDate(date);
}