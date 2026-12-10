'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDateTime, formatQuantity } from '@/lib/format';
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

interface InventoryItem {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  usedInRecipes: number;
}

interface Movement {
  id: string;
  type: string;
  quantity: number;
  note: string | null;
  createdAt: string;
  itemName: string;
  unit: string;
  byName: string | null;
}

export default function InventoryPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const isOwner = user?.role === 'OWNER';

  const [items, setItems] = useState<InventoryItem[] | null>(null);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [itemModal, setItemModal] = useState<{ mode: 'create' } | { mode: 'edit'; item: InventoryItem } | null>(null);
  const [movementModal, setMovementModal] = useState<InventoryItem | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [itemsData, movementsData] = await Promise.all([
        api.get<InventoryItem[]>('/inventory'),
        api.get<Movement[]>('/inventory/movements'),
      ]);
      setItems(itemsData);
      setMovements(movementsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('inventory.loadFailed'));
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title={t('inventory.title')}
        subtitle={t('inventory.subtitle')}
        actions={<Button onClick={() => setItemModal({ mode: 'create' })}>{t('inventory.addItem')}</Button>}
      />

      {error && <p className="mb-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>}

      <Card className="mb-6">
        {items === null ? (
          <div className="flex h-48 items-center justify-center">
            <Spinner />
          </div>
        ) : items.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">{t('inventory.empty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClasses.table}>
              <thead>
                <tr>
                  <th className={tableClasses.th}>{t('inventory.thItem')}</th>
                  <th className={tableClasses.th}>{t('inventory.thQuantity')}</th>
                  <th className={tableClasses.th}>{t('inventory.thLowStockAt')}</th>
                  <th className={tableClasses.th}>{t('common.status')}</th>
                  <th className={tableClasses.th}>{t('inventory.thUsedIn')}</th>
                  <th className={tableClasses.th}></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className={`${tableClasses.td} font-medium`}>
                      {item.name} <span className="text-xs text-slate-400">({item.unit})</span>
                    </td>
                    <td className={`${tableClasses.td} font-semibold`}>{formatQuantity(item.quantity)}</td>
                    <td className={tableClasses.td}>{formatQuantity(item.lowStockThreshold)}</td>
                    <td className={tableClasses.td}>
                      <Badge tone={item.isLowStock ? 'warning' : 'success'}>
                        {item.isLowStock ? t('inventory.low') : t('inventory.ok')}
                      </Badge>
                    </td>
                    <td className={tableClasses.td}>
                      {t('inventory.recipesCount', { count: item.usedInRecipes })}
                    </td>
                    <td className={tableClasses.td}>
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" onClick={() => setMovementModal(item)}>{t('inventory.movement')}</Button>
                        <Button variant="ghost" onClick={() => setItemModal({ mode: 'edit', item })}>{t('common.edit')}</Button>
                        {isOwner && (
                          <Button
                            variant="ghost"
                            className="text-red-600 hover:bg-red-50"
                            onClick={async () => {
                              if (!confirm(t('inventory.deleteConfirm', { name: item.name }))) return;
                              try {
                                await api.delete(`/inventory/${item.id}`);
                                await load();
                              } catch (err) {
                                alert(err instanceof Error ? err.message : t('common.deleteFailed'));
                              }
                            }}
                          >
                            {t('common.delete')}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <h2 className="mb-3 font-semibold text-slate-900">{t('inventory.recentMovements')}</h2>
      <Card>
        {movements.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">{t('inventory.noMovements')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClasses.table}>
              <thead>
                <tr>
                  <th className={tableClasses.th}>{t('inventory.thWhen')}</th>
                  <th className={tableClasses.th}>{t('inventory.thItem')}</th>
                  <th className={tableClasses.th}>{t('inventory.thType')}</th>
                  <th className={tableClasses.th}>{t('inventory.thChange')}</th>
                  <th className={tableClasses.th}>{t('inventory.thBy')}</th>
                  <th className={tableClasses.th}>{t('common.note')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((movement) => (
                  <tr key={movement.id}>
                    <td className={tableClasses.td}>{formatDateTime(movement.createdAt)}</td>
                    <td className={`${tableClasses.td} font-medium`}>{movement.itemName}</td>
                    <td className={tableClasses.td}>
                      <Badge tone={movement.type === 'SALE' ? 'neutral' : movement.type === 'WASTE' ? 'danger' : 'success'}>
                        {movement.type}
                      </Badge>
                    </td>
                    <td className={`${tableClasses.td} font-semibold ${movement.quantity < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                      {movement.quantity > 0 ? '+' : ''}{formatQuantity(movement.quantity)} {movement.unit}
                    </td>
                    <td className={tableClasses.td}>{movement.byName ?? '—'}</td>
                    <td className={tableClasses.td}>{movement.note ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {itemModal && (
        <ItemModal
          modal={itemModal}
          saving={saving}
          onClose={() => setItemModal(null)}
          onSaved={async () => {
            setItemModal(null);
            await load();
          }}
          setSaving={setSaving}
          setError={setError}
        />
      )}

      {movementModal && (
        <MovementModal
          item={movementModal}
          onClose={() => setMovementModal(null)}
          onSaved={async () => {
            setMovementModal(null);
            await load();
          }}
          setError={setError}
        />
      )}
    </div>
  );
}

function ItemModal({
  modal,
  saving,
  onClose,
  onSaved,
  setSaving,
  setError,
}: {
  modal: { mode: 'create' } | { mode: 'edit'; item: InventoryItem };
  saving: boolean;
  onClose: () => void;
  onSaved: () => void;
  setSaving: (value: boolean) => void;
  setError: (value: string | null) => void;
}) {
  const { t } = useTranslation();
  const editing = modal.mode === 'edit' ? modal.item : null;
  const [name, setName] = useState(editing?.name ?? '');
  const [unit, setUnit] = useState(editing?.unit ?? '');
  const [quantity, setQuantity] = useState(editing ? String(editing.quantity) : '');
  const [threshold, setThreshold] = useState(editing ? String(editing.lowStockThreshold) : '');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await api.patch(`/inventory/${editing.id}`, {
          name: name.trim(),
          unit: unit.trim(),
          lowStockThreshold: Number(threshold) || 0,
        });
      } else {
        await api.post('/inventory', {
          name: name.trim(),
          unit: unit.trim(),
          quantity: Number(quantity) || 0,
          lowStockThreshold: Number(threshold) || 0,
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title={editing ? t('inventory.editItem', { name: editing.name }) : t('inventory.addInventoryItem')}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input label={t('common.name')} required value={name} onChange={(e) => setName(e.target.value)} placeholder="Milk" />
        <Input
          label={t('inventory.unit')}
          required
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          placeholder={t('inventory.unitPlaceholder')}
        />
        {!editing && (
          <Input
            label={t('inventory.startingQuantity')}
            type="number"
            step="0.001"
            min="0"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        )}
        <Input
          label={t('inventory.lowStockThreshold')}
          type="number"
          step="0.001"
          min="0"
          value={threshold}
          onChange={(e) => setThreshold(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" disabled={saving}>{saving ? t('common.saving') : t('common.save')}</Button>
        </div>
      </form>
    </Modal>
  );
}

function MovementModal({
  item,
  onClose,
  onSaved,
  setError,
}: {
  item: InventoryItem;
  onClose: () => void;
  onSaved: () => void;
  setError: (value: string | null) => void;
}) {
  const { t } = useTranslation();
  const [type, setType] = useState('PURCHASE');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post(`/inventory/${item.id}/movements`, {
        type,
        quantity: Number(quantity),
        note: note.trim() || undefined,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('inventory.movementFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title={t('inventory.movementTitle', { name: item.name })} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Select label={t('inventory.thType')} value={type} onChange={(e) => setType(e.target.value)}>
          <option value="PURCHASE">{t('inventory.purchase')}</option>
          <option value="WASTE">{t('inventory.waste')}</option>
          <option value="ADJUSTMENT">{t('inventory.adjustment')}</option>
        </Select>
        <Input
          label={t('inventory.quantityIn', { unit: item.unit })}
          type="number"
          step="0.001"
          required
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
        />
        <Input label={t('common.noteOptional')} value={note} onChange={(e) => setNote(e.target.value)} />
        <p className="text-xs text-slate-400">
          {t('inventory.currentQuantity', { quantity: formatQuantity(item.quantity), unit: item.unit })}
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" disabled={saving}>{saving ? t('common.saving') : t('inventory.recordMovement')}</Button>
        </div>
      </form>
    </Modal>
  );
}