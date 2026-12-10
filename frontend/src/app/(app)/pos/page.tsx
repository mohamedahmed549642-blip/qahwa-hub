'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { Badge, Button, Card, Input, Modal, Spinner } from '@/components/ui';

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
  imageUrl: string | null;
  category: { id: string; name: string } | null;
  optionGroups: OptionGroup[];
}

interface Category {
  id: string;
  name: string;
}

/** One line in the order panel: same product + same options = one line (custom items key on name+price). */
interface CartLine {
  key: string; // p|productId|sortedOptionIds — c|customName|unitPrice
  product: Product | null; // null for custom (one-off) items
  quantity: number;
  optionIds: string[];
  optionsText: string | null;
  unitPrice: number;
  customName?: string;
}

interface OrderItemLine {
  id: string;
  productName: string;
  optionsText: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

/** A table tab with its full item list (from the order endpoints). */
interface TabOrder {
  id: string;
  orderNumber: number;
  tableNumber: number | null;
  status: string;
  subtotal: number;
  discount: number;
  total: number;
  createdAt: string;
  items: OrderItemLine[];
}

/** Summary row from GET /orders/open-tables. */
interface OpenTabSummary {
  id: string;
  orderNumber: number;
  tableNumber: number;
  subtotal: number;
  discount: number;
  total: number;
  itemCount: number;
  createdAt: string;
}

interface CreatedOrder {
  id: string;
  orderNumber: number;
  tableNumber: number | null;
  total: number;
  /** False = settled as unpaid (customer pays later). */
  paid?: boolean;
}

const TABLE_NUMBERS = Array.from({ length: 16 }, (_, i) => i + 1);

/** "42m" / "1h 05m" — how long a tab has been open. */
function formatElapsed(from: string, now: number): string {
  const minutes = Math.max(0, Math.floor((now - new Date(from).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

export default function PosPage() {
  const { t } = useTranslation();
  const router = useRouter();

  const [products, setProducts] = useState<Product[] | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [currency, setCurrency] = useState('EGP');
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<CreatedOrder | null>(null);

  // Order panel (cart)
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Table selection (null = takeaway)
  const [selectedTable, setSelectedTable] = useState<number | null>(null);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [modalChoice, setModalChoice] = useState<number | 'takeaway' | null>(null);

  // Customize popup
  const [customize, setCustomize] = useState<Product | null>(null);
  const [customizeQty, setCustomizeQty] = useState(1);
  const [customizeSel, setCustomizeSel] = useState<Record<string, string[]>>({});

  // Custom (one-off) item modal
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customQty, setCustomQty] = useState(1);

  // Open tabs
  const [openTabs, setOpenTabs] = useState<OpenTabSummary[]>([]);
  const [panelTab, setPanelTab] = useState<TabOrder | null>(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const [settleDiscount, setSettleDiscount] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Payment choices (takeaway checkout + settle modal)
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [payNow, setPayNow] = useState(true);
  const [cashReceived, setCashReceived] = useState('');
  const [customerName, setCustomerName] = useState('');

  // Success after sending an order to a table
  const [sentToTable, setSentToTable] = useState<{
    tableNumber: number;
    addedToTab: boolean;
    order: TabOrder;
  } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [productsData, categoriesData, tenant] = await Promise.all([
          api.get<Product[]>('/catalog/products'),
          api.get<Category[]>('/catalog/categories'),
          api.get<{ currency: string }>('/tenants/me'),
        ]);
        setProducts(productsData);
        setCategories(categoriesData);
        setCurrency(tenant.currency || 'EGP');
      } catch (err) {
        setError(err instanceof Error ? err.message : t('pos.loadFailed'));
      }
    })();
  }, [t]);

  const refreshOpenTabs = useCallback(async () => {
    try {
      setOpenTabs(await api.get<OpenTabSummary[]>('/orders/open-tables'));
    } catch {
      // Keep the last known list; the next poll retries.
    }
  }, []);

  // Poll open tabs every 20s + tick elapsed times every 10s.
  useEffect(() => {
    refreshOpenTabs();
    const tabsTimer = setInterval(refreshOpenTabs, 20000);
    const tickTimer = setInterval(() => setNow(Date.now()), 10000);
    return () => {
      clearInterval(tabsTimer);
      clearInterval(tickTimer);
    };
  }, [refreshOpenTabs]);

  const openTabsByTable = useMemo(
    () => new Map(openTabs.map((tab) => [tab.tableNumber, tab])),
    [openTabs],
  );

  const filteredProducts = useMemo(() => {
    if (!products) return [];
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory = activeCategory === 'ALL' || product.category?.id === activeCategory;
      const matchesSearch = !query || product.name.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [products, activeCategory, search]);

  /** The open tab of the currently selected table (if any). */
  const activeTabSummary = selectedTable != null ? openTabsByTable.get(selectedTable) : undefined;

  // ---- Cart ----

  function addLine(
    product: Product,
    optionIds: string[],
    optionsText: string | null,
    unitPrice: number,
    quantity = 1,
  ) {
    const sorted = [...optionIds].sort();
    const key = `${product.id}|${sorted.join(',')}`;
    setCart((current) => {
      const existing = current.find((line) => line.key === key);
      if (existing) {
        return current.map((line) =>
          line.key === key ? { ...line, quantity: line.quantity + quantity } : line,
        );
      }
      return [...current, { key, product, quantity, optionIds: sorted, optionsText, unitPrice }];
    });
  }

  function changeQuantity(key: string, delta: number) {
    setCart((current) =>
      current
        .map((line) => (line.key === key ? { ...line, quantity: line.quantity + delta } : line))
        .filter((line) => line.quantity > 0),
    );
  }

  /** Adds a custom (one-off) item line — merged by name + price. */
  function addCustomLine(name: string, price: number, quantity = 1) {
    const key = `c|${name}|${price}`;
    setCart((current) => {
      const existing = current.find((line) => line.key === key);
      if (existing) {
        return current.map((line) =>
          line.key === key ? { ...line, quantity: line.quantity + quantity } : line,
        );
      }
      return [
        ...current,
        { key, product: null, quantity, optionIds: [], optionsText: null, unitPrice: price, customName: name },
      ];
    });
  }

  function removeLine(key: string) {
    setCart((current) => current.filter((line) => line.key !== key));
  }

  function clearCart() {
    setCart([]);
    setDiscount('');
    setNote('');
  }

  // ---- Product tap / customize popup ----

  function tapProduct(product: Product) {
    if (product.optionGroups.length > 0) {
      // Preselect the first option of every single-choice group.
      const initial: Record<string, string[]> = {};
      for (const group of product.optionGroups) {
        if (group.maxSelect === 1 && group.options.length > 0) {
          initial[group.id] = [group.options[0].id];
        }
      }
      setCustomizeSel(initial);
      setCustomizeQty(1);
      setCustomize(product);
    } else {
      addLine(product, [], null, product.price);
    }
  }

  function toggleOption(group: OptionGroup, optionId: string) {
    setCustomizeSel((current) => {
      const selected = current[group.id] ?? [];
      if (group.maxSelect === 1) {
        return { ...current, [group.id]: [optionId] };
      }
      if (selected.includes(optionId)) {
        return { ...current, [group.id]: selected.filter((id) => id !== optionId) };
      }
      if (selected.length >= group.maxSelect) return current; // cap reached
      return { ...current, [group.id]: [...selected, optionId] };
    });
  }

  const customizeUnitPrice = useMemo(() => {
    if (!customize) return 0;
    let price = customize.price;
    for (const group of customize.optionGroups) {
      for (const option of group.options) {
        if ((customizeSel[group.id] ?? []).includes(option.id)) {
          price += option.priceDelta;
        }
      }
    }
    return Math.round(price * 100) / 100;
  }, [customize, customizeSel]);

  function confirmCustomize() {
    if (!customize) return;
    const optionIds: string[] = [];
    const names: string[] = [];
    for (const group of customize.optionGroups) {
      for (const option of group.options) {
        if ((customizeSel[group.id] ?? []).includes(option.id)) {
          optionIds.push(option.id);
          names.push(option.name);
        }
      }
    }
    addLine(
      customize,
      optionIds,
      names.length > 0 ? names.join(', ') : null,
      customizeUnitPrice,
      customizeQty,
    );
    setCustomize(null);
  }

  // ---- Custom (one-off) item ----

  const customPriceNum = Math.round((Number(customPrice) || 0) * 100) / 100;
  const customValid =
    customName.trim().length > 0 && customPrice.trim() !== '' && !isNaN(Number(customPrice)) && customPriceNum >= 0;

  function confirmCustomItem() {
    if (!customValid) return;
    addCustomLine(customName.trim(), customPriceNum, customQty);
    setCustomModalOpen(false);
    setCustomName('');
    setCustomPrice('');
    setCustomQty(1);
  }

  // ---- Pay ----

  async function pay() {
    if (cart.length === 0 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const items = cart.map((line) =>
        line.product
          ? {
              productId: line.product.id,
              quantity: line.quantity,
              ...(line.optionIds.length > 0 ? { optionIds: line.optionIds } : {}),
            }
          : {
              customName: line.customName,
              customPrice: line.unitPrice,
              quantity: line.quantity,
            },
      );
      if (selectedTable == null) {
        // Takeaway — instant completed order.
        const discountValue = Number(discount) || 0;
        const cashValue = Number(cashReceived) || 0;
        const body: Record<string, unknown> = {
          items,
          ...(discountValue > 0 ? { discount: discountValue } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        };
        if (payNow) {
          if (cashValue > 0) body.cashReceived = cashValue;
        } else {
          body.paid = false;
          if (customerName.trim()) body.customerName = customerName.trim();
        }
        const order = await api.post<CreatedOrder>('/orders', body);
        setCheckoutOpen(false);
        setCompletedOrder({ ...order, paid: payNow });
        clearCart();
      } else if (activeTabSummary) {
        // Add items to the existing open tab.
        const updated = await api.post<TabOrder>(`/orders/${activeTabSummary.id}/items`, { items });
        setSentToTable({ tableNumber: selectedTable, addedToTab: true, order: updated });
        clearCart();
        refreshOpenTabs();
      } else {
        // Open a new tab for a free table.
        const order = await api.post<TabOrder>('/orders', { items, tableNumber: selectedTable });
        setSentToTable({ tableNumber: selectedTable, addedToTab: false, order });
        clearCart();
        refreshOpenTabs();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('pos.checkoutFailed'));
    } finally {
      setSubmitting(false);
    }
  }

  // ---- Table modal + tab panel ----

  function openTableModal() {
    setModalChoice(selectedTable == null ? 'takeaway' : selectedTable);
    setTableModalOpen(true);
  }

  function confirmTableChoice() {
    if (modalChoice == null) return;
    setSelectedTable(modalChoice === 'takeaway' ? null : modalChoice);
    setTableModalOpen(false);
    setModalChoice(null);
  }

  async function openTablePanel(summary: OpenTabSummary) {
    try {
      setPanelTab(await api.get<TabOrder>(`/orders/${summary.id}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('pos.loadFailed'));
    }
  }

  /** Pay button: takeaway opens the payment-choices modal; tables act directly
   *  (their payment happens later, at settle time). */
  function startCheckout() {
    if (selectedTable == null) {
      setPayNow(true);
      setCashReceived('');
      setCustomerName('');
      setCheckoutOpen(true);
    } else {
      pay();
    }
  }

  async function settleTab() {
    if (!panelTab) return;
    setBusy(true);
    setError(null);
    try {
      const discountValue = Number(settleDiscount) || 0;
      const cashValue = Number(cashReceived) || 0;
      const body: Record<string, unknown> = {
        ...(discountValue > 0 ? { discount: discountValue } : {}),
      };
      if (payNow) {
        if (cashValue > 0) body.cashReceived = cashValue;
      } else {
        body.paid = false;
        if (customerName.trim()) body.customerName = customerName.trim();
      }
      const settled = await api.post<TabOrder>(`/orders/${panelTab.id}/settle`, body);
      setSettleOpen(false);
      setPanelTab(null);
      setCompletedOrder({
        id: settled.id,
        orderNumber: settled.orderNumber,
        tableNumber: settled.tableNumber,
        total: settled.total,
        paid: payNow,
      });
      refreshOpenTabs();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('pos.checkoutFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function cancelTab() {
    if (!panelTab) return;
    if (!confirm(t('pos.cancelTabConfirm'))) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/orders/${panelTab.id}/cancel`);
      setPanelTab(null);
      refreshOpenTabs();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('pos.checkoutFailed'));
    } finally {
      setBusy(false);
    }
  }

  if (!products && !error) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  const subtotal = cart.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const discountValue = Math.min(Number(discount) || 0, subtotal);
  const total = Math.max(0, subtotal - discountValue);
  const settleDiscountValue = Math.min(Number(settleDiscount) || 0, panelTab?.subtotal ?? 0);
  const settleTotal = Math.max(0, (panelTab?.subtotal ?? 0) - settleDiscountValue);
  const panelItemCount = panelTab?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  // Cash calculator (shared by the takeaway checkout + settle modals)
  const cashValueNum = Number(cashReceived) || 0;
  const checkoutChange = Math.round((cashValueNum - total) * 100) / 100;
  const settleChange = Math.round((cashValueNum - settleTotal) * 100) / 100;
  const checkoutShort = payNow && cashValueNum > 0 && checkoutChange < 0;
  const settleShort = payNow && cashValueNum > 0 && settleChange < 0;

  const payLabel = selectedTable == null
    ? t('pos.charge', { amount: formatMoney(total, currency) })
    : activeTabSummary
      ? t('pos.addToTab')
      : t('pos.sendToTable');

  const errorBox = error ? (
    <p className="mb-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p>
  ) : null;

  const filters = (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          className="w-full sm:w-64"
          placeholder={t('pos.searchProducts')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <button
          onClick={() => setActiveCategory('ALL')}
          className={`rounded-full px-4 py-1.5 text-sm font-medium ${
            activeCategory === 'ALL' ? 'bg-brand text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          {t('pos.all')}
        </button>
        {categories.map((category) => (
          <button
            key={category.id}
            onClick={() => setActiveCategory(category.id)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${
              activeCategory === category.id ? 'bg-brand text-white' : 'bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {category.name}
          </button>
        ))}
      </div>
    </>
  );

  const productGrid =
    filteredProducts.length === 0 ? (
      <Card className="p-8 text-center text-sm text-slate-500">{t('pos.noProducts')}</Card>
    ) : (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {filteredProducts.map((product) => (
          <button
            key={product.id}
            onClick={() => tapProduct(product)}
            className="relative flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-start shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand hover:shadow-md"
          >
            {product.optionGroups.length > 0 && (
              <span className="absolute end-1.5 top-1.5 z-10 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-brand-dark shadow-sm">
                {t('pos.customize')}
              </span>
            )}
            {product.imageUrl ? (
              <img src={product.imageUrl} alt={product.name} className="h-16 w-full object-cover" />
            ) : (
              <div className="flex h-16 w-full items-center justify-center bg-brand/10 text-xl font-bold text-brand-dark">
                {product.name.charAt(0)}
              </div>
            )}
            <div className="flex flex-1 flex-col justify-between p-3">
              <span className="line-clamp-2 text-sm font-medium text-slate-800">{product.name}</span>
              <span className="text-sm font-bold text-brand-dark">{formatMoney(product.price, currency)}</span>
            </div>
          </button>
        ))}
      </div>
    );

  return (
    <div className="flex flex-col gap-4 lg:h-full lg:flex-row">
      {/* Products side */}
      <div className="min-w-0 flex-1">
        {errorBox}
        {filters}
        {productGrid}
      </div>

      {/* Order panel */}
      <Card className="flex w-full flex-col p-4 lg:h-full lg:w-96">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">{t('pos.orderDetails')}</h2>
          {cart.length > 0 && (
            <button
              onClick={clearCart}
              title={t('pos.clearOrder')}
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-500"
            >
              <TrashIcon className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="min-h-24 flex-1 space-y-2 overflow-y-auto">
          {cart.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">{t('pos.tapProducts')}</p>
          ) : (
            cart.map((line) => (
              <div key={line.key} className="flex items-center gap-2.5 rounded-lg bg-slate-50 p-2.5">
                {line.product?.imageUrl ? (
                  <img
                    src={line.product.imageUrl}
                    alt=""
                    className="h-10 w-10 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${
                      line.product ? 'bg-brand/10 text-brand-dark' : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {(line.product?.name ?? line.customName ?? '').charAt(0)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">
                    {line.product?.name ?? line.customName}
                  </p>
                  {line.optionsText && (
                    <p className="truncate text-xs font-medium text-brand-dark">{line.optionsText}</p>
                  )}
                  {!line.product && (
                    <p className="truncate text-xs font-medium text-amber-600">{t('pos.customItemTitle')}</p>
                  )}
                  <p className="text-xs text-slate-500">
                    {formatMoney(line.unitPrice, currency)} / {t('pos.each')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => changeQuantity(line.key, -1)}
                    className="h-7 w-7 rounded-lg bg-white text-slate-600 shadow-sm hover:bg-slate-100"
                    aria-label="-"
                  >
                    −
                  </button>
                  <span className="w-5 text-center text-sm font-semibold">{line.quantity}</span>
                  <button
                    onClick={() => changeQuantity(line.key, 1)}
                    className="h-7 w-7 rounded-lg bg-white text-slate-600 shadow-sm hover:bg-slate-100"
                    aria-label="+"
                  >
                    +
                  </button>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <span className="text-sm font-bold text-slate-900">
                    {formatMoney(line.unitPrice * line.quantity, currency)}
                  </span>
                  <button
                    onClick={() => removeLine(line.key)}
                    className="text-xs text-slate-400 hover:text-red-500"
                    aria-label="✕"
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <button
          onClick={() => setCustomModalOpen(true)}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 py-2 text-sm font-medium text-slate-500 transition-colors hover:border-brand hover:text-brand-dark"
        >
          <PlusIcon className="h-4 w-4" />
          {t('pos.customItem')}
        </button>

        <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
          <div className="flex justify-between text-sm text-slate-600">
            <span>{t('common.subtotal')}</span>
            <span>{formatMoney(subtotal, currency)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm text-slate-600">
            <span className="shrink-0">{t('common.discount')}</span>
            <input
              type="number"
              min={0}
              max={subtotal}
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              placeholder="0"
              className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-end text-sm outline-none focus:border-brand"
            />
          </div>
          <div className="flex justify-between text-lg font-bold text-slate-900">
            <span>{t('common.total')}</span>
            <span>{formatMoney(total, currency)}</span>
          </div>

          <button
            onClick={openTableModal}
            className="flex w-full items-center justify-between rounded-lg border border-slate-300 px-3 py-2 text-sm transition-colors hover:border-brand"
          >
            <span className="text-slate-600">{t('pos.selectTable')}</span>
            <span className="flex items-center gap-1.5 font-semibold text-brand-dark">
              {selectedTable == null ? (
                <>
                  <TakeawayIcon className="h-4 w-4" />
                  {t('pos.takeawayOrder')}
                </>
              ) : (
                <>
                  <TableIcon className="h-4 w-4" />
                  {t('pos.tableN', { number: selectedTable })}
                </>
              )}
            </span>
          </button>

          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('pos.orderNoteOptional')}
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-brand"
          />

          <Button className="w-full py-3 text-base" disabled={cart.length === 0 || submitting} onClick={startCheckout}>
            {submitting ? t('pos.processing') : payLabel}
          </Button>
        </div>
      </Card>

      {/* Table selection modal — floor plan */}
      <Modal open={tableModalOpen} title={t('pos.selectTable')} onClose={() => setTableModalOpen(false)} wide>
        <div className="mb-4 flex items-center gap-4 text-xs text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-gradient-to-b from-brand to-brand-dark" />
            {t('pos.free')}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded bg-gradient-to-b from-amber-400 to-amber-600" />
            {t('pos.openTab')}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-3">
          {TABLE_NUMBERS.map((n) => {
            const tab = openTabsByTable.get(n);
            if (tab) {
              return (
                <button
                  key={n}
                  onClick={() => openTablePanel(tab)}
                  className="relative flex h-20 animate-pulse-glow flex-col items-center justify-center overflow-hidden rounded-xl bg-gradient-to-b from-amber-400 to-amber-600 px-1.5 text-white transition-transform hover:-translate-y-0.5"
                >
                  <span className="pointer-events-none absolute inset-x-2 top-1 h-2.5 rounded-full bg-white/25 blur-[2px]" />
                  <span className="text-lg font-bold drop-shadow">{n}</span>
                  <span className="truncate text-[10px] font-semibold">
                    {t('pos.tabItems', { count: tab.itemCount })} · {formatMoney(tab.total, currency)}
                  </span>
                  <span className="text-[9px] font-medium opacity-90">{formatElapsed(tab.createdAt, now)}</span>
                </button>
              );
            }
            return (
              <button
                key={n}
                onClick={() => setModalChoice(n)}
                className={`relative flex h-20 flex-col items-center justify-center overflow-hidden rounded-xl bg-gradient-to-b from-brand to-brand-dark text-white shadow-[0_5px_0_#003ECB] transition-all hover:-translate-y-1 ${
                  modalChoice === n ? 'ring-4 ring-brand ring-offset-2' : ''
                }`}
              >
                <span className="pointer-events-none absolute inset-x-2 top-1 h-2.5 rounded-full bg-white/25 blur-[2px]" />
                <TableIcon className="h-4 w-4 opacity-80" />
                <span className="text-lg font-bold drop-shadow">{n}</span>
                <span className="text-[9px] font-semibold uppercase tracking-wide opacity-80">{t('pos.free')}</span>
              </button>
            );
          })}
        </div>

        <button
          onClick={() => setModalChoice('takeaway')}
          className={`mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm font-semibold transition-colors ${
            modalChoice === 'takeaway'
              ? 'border-brand bg-brand/5 text-brand-dark'
              : 'border-slate-300 text-slate-500 hover:border-slate-400'
          }`}
        >
          <TakeawayIcon className="h-5 w-5" />
          {t('pos.takeawayOrder')}
        </button>

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setTableModalOpen(false)}>
            {t('common.cancel')}
          </Button>
          <Button disabled={modalChoice == null} onClick={confirmTableChoice}>
            {t('pos.confirm')}
          </Button>
        </div>
      </Modal>

      {/* Customize popup */}
      <Modal open={customize !== null} title={t('pos.customize')} onClose={() => setCustomize(null)}>
        {customize && (
          <div>
            <div className="mb-4 flex items-center gap-3">
              {customize.imageUrl ? (
                <img src={customize.imageUrl} alt="" className="h-14 w-14 rounded-xl object-cover" />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-brand/10 text-xl font-bold text-brand-dark">
                  {customize.name.charAt(0)}
                </div>
              )}
              <div>
                <p className="font-semibold text-slate-900">{customize.name}</p>
                <p className="text-sm text-slate-500">{formatMoney(customize.price, currency)}</p>
              </div>
            </div>

            <div className="space-y-4">
              {customize.optionGroups.map((group) => (
                <div key={group.id}>
                  <p className="mb-1.5 text-sm font-medium text-slate-700">
                    {group.name}
                    {group.maxSelect > 1 && (
                      <span className="ms-1 text-xs font-normal text-slate-400">
                        ({t('products.multiChoice')} · {t('products.maxSelections')}: {group.maxSelect})
                      </span>
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {group.options.map((option) => {
                      const active = (customizeSel[group.id] ?? []).includes(option.id);
                      return (
                        <button
                          key={option.id}
                          onClick={() => toggleOption(group, option.id)}
                          className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
                            active
                              ? 'border-brand bg-brand text-white'
                              : 'border-slate-300 bg-white text-slate-600 hover:border-brand'
                          }`}
                        >
                          {option.name}
                          {option.priceDelta > 0 && (
                            <span className={`ms-1 text-xs ${active ? 'text-white/80' : 'text-slate-400'}`}>
                              +{formatMoney(option.priceDelta, currency)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setCustomizeQty((q) => Math.max(1, q - 1))}
                  className="h-8 w-8 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                  aria-label="-"
                >
                  −
                </button>
                <span className="w-6 text-center text-base font-semibold">{customizeQty}</span>
                <button
                  onClick={() => setCustomizeQty((q) => q + 1)}
                  className="h-8 w-8 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                  aria-label="+"
                >
                  +
                </button>
              </div>
              <p className="text-lg font-bold text-slate-900">
                {formatMoney(customizeUnitPrice * customizeQty, currency)}
              </p>
            </div>
            <Button className="mt-4 w-full py-3 text-base" onClick={confirmCustomize}>
              {t('pos.addToOrder')}
            </Button>
          </div>
        )}
      </Modal>

      {/* Custom (one-off) item modal */}
      <Modal open={customModalOpen} title={t('pos.customItemTitle')} onClose={() => setCustomModalOpen(false)}>
        <div>
          <Input
            label={t('pos.itemName')}
            placeholder={t('pos.itemNamePlaceholder')}
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            maxLength={100}
            autoFocus
          />
          <div className="mt-3">
            <Input
              label={t('pos.itemPrice')}
              type="number"
              min={0}
              step="0.5"
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
              placeholder="0"
            />
          </div>
          <div className="mt-5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCustomQty((q) => Math.max(1, q - 1))}
                className="h-8 w-8 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                aria-label="-"
              >
                −
              </button>
              <span className="w-6 text-center text-base font-semibold">{customQty}</span>
              <button
                onClick={() => setCustomQty((q) => q + 1)}
                className="h-8 w-8 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                aria-label="+"
              >
                +
              </button>
            </div>
            <p className="text-lg font-bold text-slate-900">
              {formatMoney(customPriceNum * customQty, currency)}
            </p>
          </div>
          <Button className="mt-4 w-full py-3 text-base" disabled={!customValid} onClick={confirmCustomItem}>
            {t('pos.addToOrder')}
          </Button>
        </div>
      </Modal>

      {/* Table tab panel */}
      <Modal
        open={panelTab !== null}
        title={t('pos.tableN', { number: panelTab?.tableNumber ?? '' })}
        onClose={() => setPanelTab(null)}
      >
        {panelTab && (
          <div>
            <div className="mb-4 flex items-center justify-between text-sm text-slate-500">
              <span>{t('pos.orderNumber', { number: panelTab.orderNumber })}</span>
              <span className="font-medium text-amber-600">{formatElapsed(panelTab.createdAt, now)}</span>
            </div>

            <div className="max-h-56 space-y-2 overflow-y-auto">
              {panelTab.items.map((item) => (
                <div key={item.id}>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-700">
                      {item.quantity}× {item.productName}
                    </span>
                    <span className="font-medium">{formatMoney(item.lineTotal, currency)}</span>
                  </div>
                  {item.optionsText && <p className="text-xs text-slate-400">{item.optionsText}</p>}
                </div>
              ))}
            </div>

            <div className="mt-4 space-y-1 border-t border-slate-200 pt-3 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>{t('common.subtotal')}</span>
                <span>{formatMoney(panelTab.subtotal, currency)}</span>
              </div>
              {panelTab.discount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>{t('common.discount')}</span>
                  <span>−{formatMoney(panelTab.discount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-slate-900">
                <span>{t('common.total')}</span>
                <span>{formatMoney(panelTab.total, currency)}</span>
              </div>
            </div>

            <div className="mt-5 space-y-2">
              <Button
                className="w-full"
                onClick={() => {
                  setSelectedTable(panelTab.tableNumber);
                  setPanelTab(null);
                }}
              >
                {t('pos.addItems')}
              </Button>
              <div className="flex gap-2">
              <Button
                className="flex-1"
                onClick={() => {
                  setSettleDiscount('');
                  setPayNow(true);
                  setCashReceived('');
                  setCustomerName('');
                  setSettleOpen(true);
                }}
              >
                {t('pos.settle')}
              </Button>
                <Button variant="danger" className="flex-1" disabled={busy} onClick={cancelTab}>
                  {t('pos.cancelTab')}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Takeaway checkout modal — payment choices (cash calculator / pay later) */}
      <Modal open={checkoutOpen} title={t('pos.checkoutTitle')} onClose={() => setCheckoutOpen(false)}>
        <div>
          <div className="mb-4 flex justify-between text-lg font-bold text-slate-900">
            <span>{t('common.total')}</span>
            <span>{formatMoney(total, currency)}</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPayNow(true)}
              className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                payNow ? 'bg-brand text-white' : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t('pos.payNow')}
            </button>
            <button
              type="button"
              onClick={() => setPayNow(false)}
              className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                !payNow ? 'bg-amber-500 text-white' : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t('pos.payLater')}
            </button>
          </div>

          {payNow ? (
            <>
              <div className="mt-4">
                <Input
                  label={t('pos.cashReceived')}
                  type="number"
                  min={0}
                  value={cashReceived}
                  onChange={(e) => setCashReceived(e.target.value)}
                  placeholder={total.toFixed(2)}
                />
              </div>
              {cashValueNum > 0 && (
                <p
                  className={`mt-2 text-sm font-semibold ${
                    checkoutShort ? 'text-red-600' : 'text-emerald-600'
                  }`}
                >
                  {checkoutShort
                    ? t('pos.notEnoughCash')
                    : `${t('pos.change')}: ${formatMoney(checkoutChange, currency)}`}
                </p>
              )}
            </>
          ) : (
            <div className="mt-4">
              <Input
                label={t('pos.customerNameLabel')}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder={t('pos.customerNamePlaceholder')}
              />
              <p className="mt-2 text-sm text-amber-600">{t('pos.payLaterHint')}</p>
            </div>
          )}

          <Button
            className="mt-4 w-full py-3 text-base"
            disabled={submitting || checkoutShort}
            onClick={pay}
          >
            {submitting ? t('pos.processing') : t('pos.confirmCheckout')}
          </Button>
        </div>
      </Modal>

      {/* Settle modal */}
      <Modal open={settleOpen} title={t('pos.settleTitle')} onClose={() => setSettleOpen(false)}>
        {panelTab && (
          <div>
            <p className="mb-4 text-sm text-slate-500">
              {t('pos.tableN', { number: panelTab.tableNumber })} — {t('pos.tabItems', { count: panelItemCount })}
            </p>
            <div className="mb-3 flex justify-between text-sm text-slate-600">
              <span>{t('common.subtotal')}</span>
              <span>{formatMoney(panelTab.subtotal, currency)}</span>
            </div>
            <Input
              label={t('pos.settleDiscountLabel')}
              type="number"
              min={0}
              max={panelTab.subtotal}
              value={settleDiscount}
              onChange={(e) => setSettleDiscount(e.target.value)}
              placeholder="0"
            />
            <div className="mt-4 flex justify-between text-lg font-bold text-slate-900">
              <span>{t('common.total')}</span>
              <span>{formatMoney(settleTotal, currency)}</span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPayNow(true)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                  payNow ? 'bg-brand text-white' : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {t('pos.payNow')}
              </button>
              <button
                type="button"
                onClick={() => setPayNow(false)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                  !payNow ? 'bg-amber-500 text-white' : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {t('pos.payLater')}
              </button>
            </div>

            {payNow ? (
              <>
                <div className="mt-4">
                  <Input
                    label={t('pos.cashReceived')}
                    type="number"
                    min={0}
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    placeholder={settleTotal.toFixed(2)}
                  />
                </div>
                {cashValueNum > 0 && (
                  <p
                    className={`mt-2 text-sm font-semibold ${
                      settleShort ? 'text-red-600' : 'text-emerald-600'
                    }`}
                  >
                    {settleShort
                      ? t('pos.notEnoughCash')
                      : `${t('pos.change')}: ${formatMoney(settleChange, currency)}`}
                  </p>
                )}
              </>
            ) : (
              <div className="mt-4">
                <Input
                  label={t('pos.customerNameLabel')}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={t('pos.customerNamePlaceholder')}
                />
                <p className="mt-2 text-sm text-amber-600">{t('pos.payLaterHint')}</p>
              </div>
            )}

            <Button className="mt-4 w-full py-3 text-base" disabled={busy || settleShort} onClick={settleTab}>
              {busy ? t('pos.processing') : payNow ? t('pos.settle') : t('pos.settleUnpaid')}
            </Button>
          </div>
        )}
      </Modal>

      {/* Success after sending to a table */}
      <Modal open={sentToTable !== null} title={t('pos.orderDetails')} onClose={() => setSentToTable(null)}>
        {sentToTable && (
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100">
              <svg className="h-8 w-8 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-lg font-semibold text-slate-900">
              {sentToTable.addedToTab
                ? t('pos.addedToTab', { number: sentToTable.tableNumber })
                : t('pos.sentToTable', { number: sentToTable.tableNumber })}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {t('pos.tabItems', {
                count: sentToTable.order.items.reduce((sum, item) => sum + item.quantity, 0),
              })}{' '}
              · {formatMoney(sentToTable.order.total, currency)}
            </p>
            <div className="mt-6 flex gap-3">
              <Button
                variant="secondary"
                className="flex-1"
                onClick={() => {
                  setPanelTab(sentToTable.order);
                  setSentToTable(null);
                }}
              >
                {t('pos.viewTab')}
              </Button>
              <Button className="flex-1" onClick={() => setSentToTable(null)}>
                {t('pos.confirm')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Success modal (takeaway checkout + table settle) */}
      <Modal open={completedOrder !== null} title={t('pos.orderCompleted')} onClose={() => setCompletedOrder(null)}>
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100">
            <svg className="h-8 w-8 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <p className="text-lg font-semibold text-slate-900">{t('pos.orderNumber', { number: completedOrder?.orderNumber })}</p>
          {completedOrder?.tableNumber != null && (
            <p className="mt-1 text-sm text-slate-500">{t('pos.tableN', { number: completedOrder.tableNumber })}</p>
          )}
          {completedOrder?.paid === false ? (
            <p className="mt-1 text-sm font-semibold text-amber-600">{t('pos.unpaidSuccess')}</p>
          ) : (
            <p className="mt-1 text-slate-500">
              {formatMoney(completedOrder?.total ?? 0, currency)} — {t('pos.cash')}
            </p>
          )}
          <div className="mt-6 flex gap-3">
            <Button
              className="flex-1"
              onClick={() => {
                const orderId = completedOrder?.id;
                setCompletedOrder(null);
                router.push(`/receipt/${orderId}`);
              }}
            >
              {t('pos.printReceipt')}
            </Button>
            <Button variant="secondary" className="flex-1" onClick={() => setCompletedOrder(null)}>
              {t('pos.newOrder')}
            </Button>
          </div>
        </div>
      </Modal>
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

function TakeawayIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l-1 11a2 2 0 01-2 2H8a2 2 0 01-2-2L5 9z" />
    </svg>
  );
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" d="M12 5v14M5 12h14" />
    </svg>
  );
}

function TrashIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}>
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
      />
    </svg>
  );
}