'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { formatMoney, formatQuantity } from '@/lib/format';
import { STANDARD_PRODUCT_IMAGES } from '@/lib/productImages';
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

interface Category {
  id: string;
  name: string;
  sortOrder: number;
  productCount: number;
}

interface RecipeLine {
  inventoryItemId: string;
  inventoryItemName: string;
  unit: string;
  quantityPerUnit: number;
}

interface ProductOption {
  id: string;
  name: string;
  priceDelta: number;
}

interface OptionGroup {
  id: string;
  name: string;
  maxSelect: number;
  options: ProductOption[];
}

interface Product {
  id: string;
  name: string;
  price: number;
  cost: number | null;
  imageUrl: string | null;
  isActive: boolean;
  category: { id: string; name: string } | null;
  recipe: RecipeLine[];
  optionGroups: OptionGroup[];
}

interface InventoryItem {
  id: string;
  name: string;
  unit: string;
}

export default function ProductsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'products' | 'categories'>('products');
  const [products, setProducts] = useState<Product[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [currency, setCurrency] = useState('EGP');
  const [error, setError] = useState<string | null>(null);

  const [productModal, setProductModal] = useState<{ mode: 'create' } | { mode: 'edit'; product: Product } | null>(null);
  const [categoryModal, setCategoryModal] = useState<{ mode: 'create' } | { mode: 'edit'; category: Category } | null>(null);
  const [optionsProductId, setOptionsProductId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [productsData, categoriesData, inventoryData, tenant] = await Promise.all([
        api.get<Product[]>('/catalog/products?includeInactive=true'),
        api.get<Category[]>('/catalog/categories'),
        api.get<InventoryItem[]>('/inventory'),
        api.get<{ currency: string }>('/tenants/me'),
      ]);
      setProducts(productsData);
      setCategories(categoriesData);
      setInventoryItems(inventoryData);
      setCurrency(tenant.currency || 'EGP');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('products.loadFailed'));
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const optionsProduct = products?.find((p) => p.id === optionsProductId) ?? null;

  return (
    <div>
      <PageHeader
        title={t('products.title')}
        actions={
          tab === 'products' ? (
            <Button onClick={() => setProductModal({ mode: 'create' })}>{t('products.addProduct')}</Button>
          ) : (
            <Button onClick={() => setCategoryModal({ mode: 'create' })}>{t('products.addCategory')}</Button>
          )
        }
      />

      <div className="mb-4 flex gap-2">
        <button
          onClick={() => setTab('products')}
          className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === 'products' ? 'bg-brand text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
        >
          {t('products.productsTab', { count: products?.length ?? 0 })}
        </button>
        <button
          onClick={() => setTab('categories')}
          className={`rounded-full px-4 py-1.5 text-sm font-medium ${tab === 'categories' ? 'bg-brand text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
        >
          {t('products.categoriesTab', { count: categories.length })}
        </button>
      </div>

      {error && <p className="mb-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>}

      {tab === 'products' ? (
        <ProductsTable
          products={products}
          currency={currency}
          onEdit={(product) => setProductModal({ mode: 'edit', product })}
          onOptions={(product) => setOptionsProductId(product.id)}
          onDeleted={load}
        />
      ) : (
        <CategoriesTable
          categories={categories}
          onEdit={(category) => setCategoryModal({ mode: 'edit', category })}
          onChanged={load}
        />
      )}

      {productModal && (
        <ProductModal
          modal={productModal}
          categories={categories}
          inventoryItems={inventoryItems}
          saving={saving}
          onClose={() => setProductModal(null)}
          onSaved={async () => {
            setProductModal(null);
            await load();
          }}
          setSaving={setSaving}
          setError={setError}
        />
      )}

      {categoryModal && (
        <CategoryModal
          modal={categoryModal}
          onClose={() => setCategoryModal(null)}
          onSaved={async () => {
            setCategoryModal(null);
            await load();
          }}
          setError={setError}
        />
      )}

      {optionsProduct && (
        <OptionsModal
          product={optionsProduct}
          currency={currency}
          onClose={() => setOptionsProductId(null)}
          onChanged={load}
          setError={setError}
        />
      )}
    </div>
  );
}

// ---------- Products table ----------

function ProductsTable({
  products,
  currency,
  onEdit,
  onOptions,
  onDeleted,
}: {
  products: Product[] | null;
  currency: string;
  onEdit: (product: Product) => void;
  onOptions: (product: Product) => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();

  async function deleteProduct(product: Product) {
    if (!confirm(t('products.deleteConfirm', { name: product.name }))) return;
    try {
      const result = await api.delete<{ deleted: boolean; deactivated: boolean }>(`/catalog/products/${product.id}`);
      if (result.deactivated) {
        alert(t('products.deactivatedNotice'));
      }
      onDeleted();
    } catch (err) {
      alert(err instanceof Error ? err.message : t('common.deleteFailed'));
    }
  }

  if (products === null) {
    return (
      <Card>
        <div className="flex h-48 items-center justify-center">
          <Spinner />
        </div>
      </Card>
    );
  }

  if (products.length === 0) {
    return <Card className="p-8 text-center text-sm text-slate-500">{t('products.noProducts')}</Card>;
  }

  return (
    <Card>
      <div className="overflow-x-auto">
        <table className={tableClasses.table}>
          <thead>
            <tr>
              <th className={tableClasses.th}>{t('products.thName')}</th>
              <th className={tableClasses.th}>{t('products.thCategory')}</th>
              <th className={tableClasses.th}>{t('products.thPrice')}</th>
              <th className={tableClasses.th}>{t('products.thCost')}</th>
              <th className={tableClasses.th}>{t('products.thRecipe')}</th>
              <th className={tableClasses.th}>{t('products.thStatus')}</th>
              <th className={tableClasses.th}></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {products.map((product) => (
              <tr key={product.id} className="hover:bg-slate-50">
                <td className={tableClasses.td}>
                  <div className="flex items-center gap-3">
                    {product.imageUrl ? (
                      <img src={product.imageUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-sm font-bold text-brand-dark">
                        {product.name.charAt(0)}
                      </div>
                    )}
                    <span className="font-medium">{product.name}</span>
                  </div>
                </td>
                <td className={tableClasses.td}>{product.category?.name ?? '—'}</td>
                <td className={tableClasses.td}>{formatMoney(product.price, currency)}</td>
                <td className={tableClasses.td}>{product.cost !== null ? formatMoney(product.cost, currency) : '—'}</td>
                <td className={tableClasses.td}>
                  {product.recipe.length > 0 ? (
                    <span title={product.recipe.map((r) => `${r.inventoryItemName}: ${r.quantityPerUnit} ${r.unit}`).join(', ')}>
                      {t('products.ingredientsCount', { count: product.recipe.length })}
                    </span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className={tableClasses.td}>
                  <Badge tone={product.isActive ? 'success' : 'neutral'}>
                    {product.isActive ? t('common.active') : t('common.inactive')}
                  </Badge>
                </td>
                <td className={tableClasses.td}>
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => onEdit(product)}>{t('common.edit')}</Button>
                    <Button variant="ghost" onClick={() => onOptions(product)}>
                      {product.optionGroups.length > 0
                        ? `${t('products.options')} (${product.optionGroups.length})`
                        : t('products.options')}
                    </Button>
                    <Button variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => deleteProduct(product)}>
                      {t('common.delete')}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ---------- Product modal (create/edit + recipe) ----------

function ProductModal({
  modal,
  categories,
  inventoryItems,
  saving,
  onClose,
  onSaved,
  setSaving,
  setError,
}: {
  modal: { mode: 'create' } | { mode: 'edit'; product: Product };
  categories: Category[];
  inventoryItems: InventoryItem[];
  saving: boolean;
  onClose: () => void;
  onSaved: () => void;
  setSaving: (value: boolean) => void;
  setError: (value: string | null) => void;
}) {
  const { t } = useTranslation();
  const editing = modal.mode === 'edit' ? modal.product : null;

  const [name, setName] = useState(editing?.name ?? '');
  const [price, setPrice] = useState(editing ? String(editing.price) : '');
  const [cost, setCost] = useState(editing?.cost !== null && editing?.cost !== undefined ? String(editing.cost) : '');
  const [categoryId, setCategoryId] = useState(editing?.category?.id ?? '');
  const [imageUrl, setImageUrl] = useState(editing?.imageUrl ?? '');
  const [isActive, setIsActive] = useState(editing?.isActive ?? true);
  const [recipe, setRecipe] = useState<{ inventoryItemId: string; quantityPerUnit: string }[]>(
    editing?.recipe.map((r) => ({ inventoryItemId: r.inventoryItemId, quantityPerUnit: String(r.quantityPerUnit) })) ?? [],
  );

  function addRecipeLine() {
    const first = inventoryItems[0];
    if (!first) {
      alert(t('products.addInventoryFirst'));
      return;
    }
    setRecipe((current) => [...current, { inventoryItemId: first.id, quantityPerUnit: '' }]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body = {
        name: name.trim(),
        price: Number(price),
        cost: cost ? Number(cost) : undefined,
        categoryId: categoryId || undefined,
        imageUrl: imageUrl.trim() || null,
        isActive,
      };
      const saved = editing
        ? await api.patch<{ id: string }>(`/catalog/products/${editing.id}`, body)
        : await api.post<{ id: string }>('/catalog/products', body);

      const recipeItems = recipe
        .filter((line) => line.inventoryItemId && Number(line.quantityPerUnit) > 0)
        .map((line) => ({ inventoryItemId: line.inventoryItemId, quantityPerUnit: Number(line.quantityPerUnit) }));
      await api.post(`/catalog/products/${saved.id}/recipe`, { items: recipeItems });

      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title={editing ? t('products.editProduct', { name: editing.name }) : t('products.addProduct')} onClose={onClose} wide>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t('common.name')} required value={name} onChange={(e) => setName(e.target.value)} />
          <Select label={t('common.category')} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">{t('products.noCategory')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
          <Input label={t('products.thPrice')} type="number" step="0.01" min="0" required value={price} onChange={(e) => setPrice(e.target.value)} />
          <Input label={t('products.costOptional')} type="number" step="0.01" min="0" value={cost} onChange={(e) => setCost(e.target.value)} />
        </div>

        {/* Photo — pick a standard photo or paste a custom URL */}
        <div className="rounded-lg border border-slate-200 p-3">
          <p className="mb-2 text-sm font-medium text-slate-700">{t('products.photo')}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setImageUrl('')}
              title={t('products.noPhoto')}
              className={`flex h-14 w-14 items-center justify-center rounded-lg border-2 text-slate-400 ${
                imageUrl === '' ? 'border-brand bg-brand/5' : 'border-dashed border-slate-300 hover:border-slate-400'
              }`}
            >
              ✕
            </button>
            {STANDARD_PRODUCT_IMAGES.map((img) => (
              <button
                key={img.url}
                type="button"
                onClick={() => setImageUrl(img.url)}
                title={t(`products.${img.labelKey}`)}
                className={`h-14 w-14 overflow-hidden rounded-lg border-2 ${
                  imageUrl === img.url ? 'border-brand ring-2 ring-brand/20' : 'border-transparent hover:border-slate-300'
                }`}
              >
                <img src={img.url} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
          <div className="mt-3">
            <Input
              label={t('products.photoUrl')}
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://…"
            />
          </div>
        </div>

        {editing && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            {t('products.activeInPos')}
          </label>
        )}

        {/* Recipe */}
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium text-slate-700">{t('products.recipeHint')}</p>
            <Button type="button" variant="secondary" onClick={addRecipeLine}>{t('products.addIngredient')}</Button>
          </div>
          {recipe.length === 0 ? (
            <p className="text-xs text-slate-400">{t('products.noIngredients')}</p>
          ) : (
            <div className="space-y-2">
              {recipe.map((line, index) => (
                <div key={index} className="flex gap-2">
                  <select
                    className="flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    value={line.inventoryItemId}
                    onChange={(e) =>
                      setRecipe((current) =>
                        current.map((l, i) => (i === index ? { ...l, inventoryItemId: e.target.value } : l)),
                      )
                    }
                  >
                    {inventoryItems.map((item) => (
                      <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    placeholder={t('products.qtyPerUnit')}
                    className="w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    value={line.quantityPerUnit}
                    onChange={(e) =>
                      setRecipe((current) =>
                        current.map((l, i) => (i === index ? { ...l, quantityPerUnit: e.target.value } : l)),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="rounded-lg px-2 text-red-500 hover:bg-red-50"
                    onClick={() => setRecipe((current) => current.filter((_, i) => i !== index))}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" disabled={saving}>{saving ? t('common.saving') : t('products.saveProduct')}</Button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Option groups manager ----------

function OptionsModal({
  product,
  currency,
  onClose,
  onChanged,
  setError,
}: {
  product: Product;
  currency: string;
  onClose: () => void;
  onChanged: () => void;
  setError: (value: string | null) => void;
}) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [multi, setMulti] = useState(false);
  const [maxSelect, setMaxSelect] = useState('3');
  const [options, setOptions] = useState<{ name: string; priceDelta: string }[]>([{ name: '', priceDelta: '' }]);

  async function deleteGroup(group: OptionGroup) {
    if (!confirm(t('products.deleteGroupConfirm', { name: group.name }))) return;
    try {
      await api.delete(`/catalog/option-groups/${group.id}`);
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : t('common.deleteFailed'));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validOptions = options.filter((o) => o.name.trim());
    if (!groupName.trim() || validOptions.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      await api.post(`/catalog/products/${product.id}/option-groups`, {
        name: groupName.trim(),
        maxSelect: multi ? Math.max(2, Number(maxSelect) || 3) : 1,
        options: validOptions.map((o) => ({
          name: o.name.trim(),
          priceDelta: o.priceDelta ? Number(o.priceDelta) : undefined,
        })),
      });
      setGroupName('');
      setMulti(false);
      setMaxSelect('3');
      setOptions([{ name: '', priceDelta: '' }]);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title={t('products.manageOptions', { name: product.name })} onClose={onClose} wide>
      <div className="space-y-3">
        {product.optionGroups.length === 0 ? (
          <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-500">{t('products.noOptionGroups')}</p>
        ) : (
          product.optionGroups.map((group) => (
            <div key={group.id} className="rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-800">
                  {group.name}
                  <span className="ms-2 text-xs font-normal text-slate-400">
                    {group.maxSelect === 1 ? t('products.singleChoice') : t('products.multiChoice')}
                  </span>
                </p>
                <button
                  onClick={() => deleteGroup(group)}
                  className="rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                >
                  {t('common.delete')}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {group.options.map((option) => (
                  <span
                    key={option.id}
                    className="rounded-full bg-brand/10 px-2.5 py-1 text-xs font-medium text-brand-dark"
                  >
                    {option.name}
                    {option.priceDelta > 0 && ` (+${formatMoney(option.priceDelta, currency)})`}
                  </span>
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3 rounded-lg border border-dashed border-slate-300 p-3">
        <p className="text-sm font-medium text-slate-700">{t('products.addOptionGroup')}</p>
        <Input label={t('products.groupName')} value={groupName} onChange={(e) => setGroupName(e.target.value)} required />
        <div className="flex gap-4 text-sm text-slate-700">
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={!multi} onChange={() => setMulti(false)} />
            {t('products.singleChoice')}
          </label>
          <label className="flex items-center gap-1.5">
            <input type="radio" checked={multi} onChange={() => setMulti(true)} />
            {t('products.multiChoice')}
          </label>
        </div>
        {multi && (
          <Input
            label={t('products.maxSelections')}
            type="number"
            min={2}
            value={maxSelect}
            onChange={(e) => setMaxSelect(e.target.value)}
            className="w-28"
          />
        )}
        <div className="space-y-2">
          {options.map((row, index) => (
            <div key={index} className="flex gap-2">
              <input
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand"
                placeholder={t('products.optionName')}
                value={row.name}
                onChange={(e) =>
                  setOptions((current) => current.map((r, i) => (i === index ? { ...r, name: e.target.value } : r)))
                }
              />
              <input
                type="number"
                step="0.01"
                min="0"
                className="w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand"
                placeholder={t('products.extraPrice')}
                value={row.priceDelta}
                onChange={(e) =>
                  setOptions((current) =>
                    current.map((r, i) => (i === index ? { ...r, priceDelta: e.target.value } : r)),
                  )
                }
              />
              <button
                type="button"
                className="rounded-lg px-2 text-red-500 hover:bg-red-50"
                onClick={() => setOptions((current) => current.filter((_, i) => i !== index))}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
        <div className="flex justify-between">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setOptions((current) => [...current, { name: '', priceDelta: '' }])}
          >
            {t('products.addOption')}
          </Button>
          <Button type="submit" disabled={saving || !groupName.trim() || options.every((o) => !o.name.trim())}>
            {saving ? t('common.saving') : t('products.saveGroup')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Categories ----------

function CategoriesTable({
  categories,
  onEdit,
  onChanged,
}: {
  categories: Category[];
  onEdit: (category: Category) => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();

  async function deleteCategory(category: Category) {
    if (!confirm(t('products.deleteCategoryConfirm', { name: category.name }))) return;
    try {
      await api.delete(`/catalog/categories/${category.id}`);
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : t('common.deleteFailed'));
    }
  }

  /** Moves a category up/down one slot by re-indexing the whole list. */
  async function move(category: Category, direction: -1 | 1) {
    const list = [...categories];
    const index = list.findIndex((c) => c.id === category.id);
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    try {
      await Promise.all(
        list.map((c, i) =>
          c.sortOrder === i
            ? Promise.resolve()
            : api.patch(`/catalog/categories/${c.id}`, { sortOrder: i }),
        ),
      );
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : t('common.saveFailed'));
    }
  }

  if (categories.length === 0) {
    return <Card className="p-8 text-center text-sm text-slate-500">{t('products.noCategories')}</Card>;
  }

  return (
    <Card>
      <div className="overflow-x-auto">
        <table className={tableClasses.table}>
          <thead>
            <tr>
              <th className={tableClasses.th}>{t('products.thOrder')}</th>
              <th className={tableClasses.th}>{t('products.thName')}</th>
              <th className={tableClasses.th}>{t('nav.products')}</th>
              <th className={tableClasses.th}></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {categories.map((category, index) => (
              <tr key={category.id} className="hover:bg-slate-50">
                <td className={tableClasses.td}>
                  <div className="flex items-center gap-1">
                    <span className="w-6 text-sm tabular-nums text-slate-500">{index + 1}</span>
                    <button
                      onClick={() => move(category, -1)}
                      disabled={index === 0}
                      title={t('products.moveUp')}
                      className="h-7 w-7 rounded-lg text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-30"
                    >
                      ↑
                    </button>
                    <button
                      onClick={() => move(category, 1)}
                      disabled={index === categories.length - 1}
                      title={t('products.moveDown')}
                      className="h-7 w-7 rounded-lg text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-30"
                    >
                      ↓
                    </button>
                  </div>
                </td>
                <td className={`${tableClasses.td} font-medium`}>{category.name}</td>
                <td className={tableClasses.td}>{category.productCount}</td>
                <td className={tableClasses.td}>
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => onEdit(category)}>{t('common.edit')}</Button>
                    <Button variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => deleteCategory(category)}>
                      {t('common.delete')}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function CategoryModal({
  modal,
  onClose,
  onSaved,
  setError,
}: {
  modal: { mode: 'create' } | { mode: 'edit'; category: Category };
  onClose: () => void;
  onSaved: () => void;
  setError: (value: string | null) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(modal.mode === 'edit' ? modal.category.name : '');
  const [sortOrder, setSortOrder] = useState(
    modal.mode === 'edit' ? String(modal.category.sortOrder) : '',
  );
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const orderNum = sortOrder.trim() === '' ? undefined : Math.max(0, Number(sortOrder));
      if (modal.mode === 'edit') {
        await api.patch(`/catalog/categories/${modal.category.id}`, {
          name: name.trim(),
          ...(orderNum !== undefined && { sortOrder: orderNum }),
        });
      } else {
        await api.post('/catalog/categories', {
          name: name.trim(),
          ...(orderNum !== undefined && { sortOrder: orderNum }),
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
    <Modal open title={modal.mode === 'edit' ? t('products.editCategory') : t('products.addCategory')} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input label={t('common.name')} required maxLength={50} value={name} onChange={(e) => setName(e.target.value)} />
        <Input
          label={t('products.menuOrder')}
          type="number"
          min={0}
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value)}
          placeholder="0"
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" disabled={saving}>{saving ? t('common.saving') : t('common.save')}</Button>
        </div>
      </form>
    </Modal>
  );
}