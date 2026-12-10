'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDate } from '@/lib/format';
import { Badge, Button, Card, Input, Modal, PageHeader, Select, Spinner, tableClasses } from '@/components/ui';

type Role = 'OWNER' | 'MANAGER' | 'CASHIER' | 'KITCHEN';

interface Employee {
  userId: string;
  email: string;
  fullName: string;
  role: Role;
  joinedAt: string;
}

const roleTone: Record<Role, 'success' | 'warning' | 'neutral'> = {
  OWNER: 'success',
  MANAGER: 'warning',
  CASHIER: 'neutral',
  KITCHEN: 'neutral',
};

export default function EmployeesPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [employees, setEmployees] = useState<Employee[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addModal, setAddModal] = useState(false);

  const load = useCallback(async () => {
    try {
      setEmployees(await api.get<Employee[]>('/tenants/me/employees'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('employees.loadFailed'));
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  async function changeRole(employee: Employee, role: Role) {
    try {
      await api.patch(`/tenants/me/employees/${employee.userId}`, { role });
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : t('employees.roleChangeFailed'));
    }
  }

  async function removeEmployee(employee: Employee) {
    if (!confirm(t('employees.removeConfirm', { name: employee.fullName }))) return;
    try {
      await api.delete(`/tenants/me/employees/${employee.userId}`);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : t('employees.removeFailed'));
    }
  }

  return (
    <div>
      <PageHeader
        title={t('employees.title')}
        subtitle={t('employees.subtitle')}
        actions={<Button onClick={() => setAddModal(true)}>{t('employees.addEmployee')}</Button>}
      />

      {error && <p className="mb-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>}

      <Card>
        {employees === null ? (
          <div className="flex h-48 items-center justify-center">
            <Spinner />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClasses.table}>
              <thead>
                <tr>
                  <th className={tableClasses.th}>{t('employees.thName')}</th>
                  <th className={tableClasses.th}>{t('employees.thEmail')}</th>
                  <th className={tableClasses.th}>{t('employees.thRole')}</th>
                  <th className={tableClasses.th}>{t('employees.thJoined')}</th>
                  <th className={tableClasses.th}></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((employee) => (
                  <tr key={employee.userId} className="hover:bg-slate-50">
                    <td className={`${tableClasses.td} font-medium`}>
                      {employee.fullName}
                      {employee.userId === user?.id && <span className="ms-1 text-xs text-slate-400">{t('employees.you')}</span>}
                    </td>
                    <td className={tableClasses.td}>{employee.email}</td>
                    <td className={tableClasses.td}>
                      {employee.role === 'OWNER' ? (
                        <Badge tone="success">{t('roles.OWNER')}</Badge>
                      ) : (
                        <select
                          className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
                          value={employee.role}
                          onChange={(e) => changeRole(employee, e.target.value as Role)}
                        >
                          <option value="MANAGER">{t('roles.MANAGER')}</option>
                          <option value="CASHIER">{t('roles.CASHIER')}</option>
                          <option value="KITCHEN">{t('roles.KITCHEN')}</option>
                        </select>
                      )}
                    </td>
                    <td className={tableClasses.td}>{formatDate(employee.joinedAt)}</td>
                    <td className={tableClasses.td}>
                      {employee.userId !== user?.id && employee.role !== 'OWNER' && (
                        <div className="flex justify-end">
                          <Button variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => removeEmployee(employee)}>
                            {t('employees.remove')}
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {addModal && (
        <AddEmployeeModal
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

function AddEmployeeModal({
  onClose,
  onSaved,
  setError,
}: {
  onClose: () => void;
  onSaved: () => void;
  setError: (value: string | null) => void;
}) {
  const { t } = useTranslation();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('CASHIER');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post('/tenants/me/employees', {
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        role,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('employees.addFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title={t('employees.addEmployee')} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input label={t('employees.fullName')} required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        <Input label={t('common.email')} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input
          label={t('employees.tempPassword')}
          type="text"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t('employees.tempPasswordHint')}
        />
        <Select label={t('common.role')} value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="CASHIER">{t('employees.cashierDesc')}</option>
          <option value="MANAGER">{t('employees.managerDesc')}</option>
          <option value="KITCHEN">{t('employees.kitchenDesc')}</option>
        </Select>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" disabled={saving}>{saving ? t('employees.adding') : t('employees.addEmployee')}</Button>
        </div>
      </form>
    </Modal>
  );
}