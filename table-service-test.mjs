// Throwaway verification of the table service endpoints (open tabs / add items / settle / cancel).
const BASE = 'http://localhost:4000/api';

async function req(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

let failed = false;
function assert(cond, label) {
  console.log(cond ? `PASS: ${label}` : `FAIL: ${label}`);
  if (!cond) failed = true;
}

(async () => {
  const login = await req('POST', '/auth/login', { email: 'demo@wassally.com', password: 'Demo123!' });
  const token = login.json?.accessToken;
  assert(!!token, 'login');

  const products = await req('GET', '/catalog/products', null, token);
  const product = products.json?.[0];
  const product2 = products.json?.[1];
  assert(!!product && !!product2, 'seeded products available');

  // 1. Open a tab on table 15
  const open = await req('POST', '/orders', {
    items: [{ productId: product.id, quantity: 1 }],
    tableNumber: 15,
  }, token);
  assert(open.status === 201, `open tab created (${open.status})`);
  assert(open.json?.status === 'OPEN', `tab status OPEN (got ${open.json?.status})`);
  assert(open.json?.payment === null, 'no payment on open tab');
  const tabId = open.json?.id;

  // 2. Duplicate tab on same table must fail
  const dup = await req('POST', '/orders', {
    items: [{ productId: product.id, quantity: 1 }],
    tableNumber: 15,
  }, token);
  assert(dup.status === 400, `duplicate table tab rejected (${dup.status})`);

  // 3. Add items (same product -> merged line, new product -> new line)
  const add = await req('POST', `/orders/${tabId}/items`, {
    items: [
      { productId: product.id, quantity: 2 },
      { productId: product2.id, quantity: 1 },
    ],
  }, token);
  assert(add.status === 201 || add.status === 200, `add items (${add.status})`);
  const mergedLine = add.json?.items?.find((i) => i.productName === product.name);
  assert(mergedLine?.quantity === 3, `same-product line merged to qty 3 (got ${mergedLine?.quantity})`);
  assert(add.json?.items?.length === 2, `two lines after add (got ${add.json?.items?.length})`);
  const unit = Number(product.price);
  const expectedSubtotal = Math.round((unit * 3 + Number(product2.price)) * 100) / 100;
  assert(add.json?.subtotal === expectedSubtotal, `subtotal recomputed (${add.json?.subtotal} vs ${expectedSubtotal})`);

  // 4. open-tables listing
  const tabs = await req('GET', '/orders/open-tables', null, token);
  const tab15 = tabs.json?.find((t) => t.tableNumber === 15);
  assert(tabs.status === 200 && !!tab15, `open-tables lists table 15 (${tabs.status})`);
  assert(tab15?.itemCount === 4, `itemCount 4 (got ${tab15?.itemCount})`);

  // 5. Settle with discount
  const settle = await req('POST', `/orders/${tabId}/settle`, { discount: 5 }, token);
  assert(settle.status === 201 || settle.status === 200, `settle (${settle.status})`);
  assert(settle.json?.status === 'COMPLETED', `settled status COMPLETED (got ${settle.json?.status})`);
  assert(settle.json?.discount === 5, `discount applied (${settle.json?.discount})`);
  assert(settle.json?.total === Math.round((expectedSubtotal - 5) * 100) / 100, `total after discount (${settle.json?.total})`);
  assert(settle.json?.payment?.method === 'CASH', 'cash payment recorded on settle');

  // 6. Table 15 no longer open
  const tabsAfter = await req('GET', '/orders/open-tables', null, token);
  assert(!tabsAfter.json?.some((t) => t.tableNumber === 15), 'table 15 free after settle');

  // 7. Cancel flow restores stock
  const invBefore = await req('GET', '/inventory', null, token);
  const open16 = await req('POST', '/orders', {
    items: [{ productId: product.id, quantity: 1 }],
    tableNumber: 16,
  }, token);
  assert(open16.json?.status === 'OPEN', 'tab on table 16 opened');
  const cancel = await req('POST', `/orders/${open16.json?.id}/cancel`, null, token);
  assert(cancel.status === 201 || cancel.status === 200, `cancel (${cancel.status})`);
  assert(cancel.json?.status === 'CANCELED', `canceled status (got ${cancel.json?.status})`);
  const invAfter = await req('GET', '/inventory', null, token);
  const beforeMap = new Map(invBefore.json?.map?.((i) => [i.id, Number(i.quantity)]));
  const stockRestored = (invAfter.json ?? []).every(
    (i) => beforeMap.has(i.id) && Math.abs(Number(i.quantity) - beforeMap.get(i.id)) < 0.0001,
  );
  assert(stockRestored, 'stock restored after cancel');

  // 8. Refund guard: canceled order cannot be refunded
  const refundCanceled = await req('POST', `/orders/${open16.json?.id}/refund`, null, token);
  assert(refundCanceled.status === 400, `refund of canceled order rejected (${refundCanceled.status})`);

  // 9. Instant takeaway order unchanged
  const instant = await req('POST', '/orders', {
    items: [{ productId: product.id, quantity: 1 }],
  }, token);
  assert(instant.json?.status === 'COMPLETED' && instant.json?.payment?.amount === instant.json?.total,
    'takeaway order instant COMPLETED with payment');

  console.log(failed ? 'TABLE_TEST_FAILED' : 'TABLE_TEST_PASSED');
  process.exit(failed ? 1 : 0);
})();