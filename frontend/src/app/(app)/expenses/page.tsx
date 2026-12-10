'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDate, formatMoney } from '@/lib/format';
import {
  Badge,
  Button,
  Card,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  tableClasses,
} from '@/components/ui';

// Stored in English (backend contract); translated for display via `expenses.cat<Key>`.
const EXPENSE_CATEGORIES = ['Supplies', 'Rent', 'Salaries', 'Maintenance', 'Utilities', 'Other'];

interface Expense {
  id: string;
  category: string;
  description: string | null;
  amount: number;
  expenseDate: string;
  createdByName: string | null;
}

export default function ExpensesPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const isOwner = user?.role === 'OWNER';

  const [expenses, setExpenses] = useState<Expense[] | null>(null);
  const [totalAmount, setTotalAmount] = useState(0);
  const [currency, setCurrency] = useState('EGP');
  const [error, setError] = useState<string | null>(null);
  const [addModal, setAddModal] = useState(false);

  /** Translate a stored category, falling back to the raw value for unknown data. */
  const categoryLabel = (category: string) => t(`expenses.cat${category}`, { defaultValue: category });

  const load = useCallback(async () => {
    try {
      const [data, tenant] = await Promise.all([
        api.get<{ expenses: Expense[]; totalAmount: number }>('/expenses'),
        api.get<{ currency: string }>('/tenants/me'),
      ]);
      setExpenses(data.expenses);
      setTotalAmount(data.totalAmount);
      setCurrency(tenant.currency || 'EGP');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('expenses.loadFailed'));
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  async function deleteExpense(expense: Expense) {
    if (!confirm(t('expenses.deleteConfirm', { category: categoryLabel(expense.category), amount: formatMoney(expense.amount, currency) }))) return;
    try {
      await api.delete(`/expenses/${expense.id}`);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : t('common.deleteFailed'));
    }
  }

  return (
    <div>
      <PageHeader
        title={t('expenses.title')}
        subtitle={t('expenses.totalLabel', { amount: formatMoney(totalAmount, currency) })}
        actions={<Button onClick={() => setAddModal(true)}>{t('expenses.addExpense')}</Button>}
      />

      {error && <p className="mb-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>}

      <Card>
        {expenses === null ? (
          <div className="flex h-48 items-center justify-center">
            <Spinner />
          </div>
        ) : expenses.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">{t('expenses.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClasses.table}>
              <thead>
                <tr>
                  <th className={tableClasses.th}>{t('expenses.thDate')}</th>
                  <th className={tableClasses.th}>{t('expenses.thCategory')}</th>
                  <th className={tableClasses.th}>{t('expenses.thDescription')}</th>
                  <th className={tableClasses.th}>{t('expenses.thAmount')}</th>
                  <th className={tableClasses.th}>{t('expenses.thBy')}</th>
                  {isOwner && <th className={tableClasses.th}></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenses.map((expense) => (
                  <tr key={expense.id} className="hover:bg-slate-50">
                    <td className={tableClasses.td}>{formatDate(expense.expenseDate)}</td>
                    <td className={tableClasses.td}>
                      <Badge tone="neutral">{categoryLabel(expense.category)}</Badge>
                    </td>
                    <td className={tableClasses.td}>{expense.description ?? '—'}</td>
                    <td className={`${tableClasses.td} font-semibold text-red-600`}>
                      {formatMoney(expense.amount, currency)}
                    </td>
                    <td className={tableClasses.td}>{expense.createdByName ?? '—'}</td>
                    {isOwner && (
                      <td className={tableClasses.td}>
                        <div className="flex justify-end">
                          <Button variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => deleteExpense(expense)}>
                            {t('common.delete')}
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {addModal && (
        <AddExpenseModal
          onClose={() => setAddModal(false)}
          onSaved={async () => {
            setAddModal(false);
            await load();
          }}
          setError={setError}
        />
      )}
    </div>
  );
}

function AddExpenseModal({
  onClose,
  onSaved,
  setError,
}: {
  onClose: () => void;
  onSaved: () => void;
  setError: (value: string | null) => void;
}) {
  const { t } = useTranslation();
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post('/expenses', {
        category,
        description: description.trim() || undefined,
        amount: Number(amount),
        expenseDate,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title={t('expenses.addExpense')} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Select label={t('common.category')} value={category} onChange={(e) => setCategory(e.target.value)}>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>{t(`expenses.cat${c}`)}</option>
          ))}
        </Select>
        <Input label={t('expenses.thAmount')} type="number" step="0.01" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
        <Input label={t('common.date')} type="date" required value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} />
        <Input label={t('common.descriptionOptional')} value={description} onChange={(e) => setDescription(e.target.value)} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" disabled={saving}>{saving ? t('common.saving') : t('expenses.addExpense')}</Button>
        </div>
      </form>
    </Modal>
  );
}