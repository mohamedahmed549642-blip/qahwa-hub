// Kitchen display API test — Qahwa Hub
// Covers: new order appears as PENDING ticket, mark ready, add-items re-pends
// the ticket, canceled orders disappear from the queue.
const API = 'http://localhost:4000/api';
const EMAIL = 'demo@qahwahub.com';
const PASSWORD = 'Demo123!';

let passed = 0;
let failed = 0;
function check(name, cond, extra) {
  if (cond) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}${extra ? ` — ${extra}` : ''}`);
  }
}

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  return { status: res.status, data };
}

const login = await api('/auth/login', { method: 'POST', body: { email: EMAIL, password: PASSWORD } });
check('login', login.status === 200 && login.data?.accessToken);
const token = login.data.accessToken;

const productsRes = await api('/catalog/products', { token });
const products = Array.isArray(productsRes.data) ? productsRes.data : [];
const product = products.find((p) => p.isActive) ?? products[0];
check('fetch products', Boolean(product?.id));

console.log('\n— Test 1: new takeaway order appears in kitchen queue —');
const order = await api('/orders', {
  method: 'POST',
  token,
  body: {
    items: [
      { productId: product.id, quantity: 2 },
      { customName: 'Special Coffee', customPrice: 30, quantity: 1 },
    ],
    note: 'no sugar',
  },
});
check('order created', order.status === 201, `status=${order.status}`);

let kitchen = await api('/orders/kitchen', { token });
check('kitchen list ok', kitchen.status === 200, `status=${kitchen.status}`);
let ticket = kitchen.data?.pending?.find((t) => t.id === order.data?.id);
check('ticket is PENDING', ticket?.kitchenStatus === 'PENDING');
check('ticket has 3 items (qty sum)', ticket?.itemCount === 3, `itemCount=${ticket?.itemCount}`);
check('ticket items include custom item', ticket?.items?.some((i) => i.productName === 'Special Coffee'));
check('ticket carries note', ticket?.note === 'no sugar');
check('ticket is takeaway (tableNumber null)', ticket?.tableNumber == null);

console.log('\n— Test 2: mark ready moves ticket to served list —');
const ready = await api(`/orders/${order.data.id}/ready`, { method: 'POST', token });
check('mark ready ok', ready.status === 201, `status=${ready.status} ${JSON.stringify(ready.data)}`);
check('response says READY', ready.data?.kitchenStatus === 'READY');

kitchen = await api('/orders/kitchen', { token });
check('no longer pending', !kitchen.data?.pending?.some((t) => t.id === order.data.id));
check('now in ready list', kitchen.data?.ready?.some((t) => t.id === order.data.id));

console.log('\n— Test 3: table tab, add items later re-pends the ticket —');
const tableNumber = 700 + Math.floor(Math.random() * 99);
const tab = await api('/orders', {
  method: 'POST',
  token,
  body: { tableNumber, items: [{ productId: product.id, quantity: 1 }] },
});
check('tab opened', tab.status === 201);
await api(`/orders/${tab.data.id}/ready`, { method: 'POST', token });
kitchen = await api('/orders/kitchen', { token });
check('tab ticket served', !kitchen.data?.pending?.some((t) => t.id === tab.data.id));

const added = await api(`/orders/${tab.data.id}/items`, {
  method: 'POST',
  token,
  body: { items: [{ productId: product.id, quantity: 2 }] },
});
check('items added to tab', added.status === 201);
kitchen = await api('/orders/kitchen', { token });
ticket = kitchen.data?.pending?.find((t) => t.id === tab.data.id);
check('ticket back to PENDING after add', ticket?.kitchenStatus === 'PENDING');
check('ticket shows table number', ticket?.tableNumber === tableNumber);
check('item count now 3', ticket?.itemCount === 3, `itemCount=${ticket?.itemCount}`);

console.log('\n— Test 4: canceled orders disappear from the queue —');
const tab2 = await api('/orders', {
  method: 'POST',
  token,
  body: { tableNumber: tableNumber + 1, items: [{ productId: product.id, quantity: 1 }] },
});
await api(`/orders/${tab2.data.id}/cancel`, { method: 'POST', token });
kitchen = await api('/orders/kitchen', { token });
check('canceled ticket not pending', !kitchen.data?.pending?.some((t) => t.id === tab2.data.id));
check('canceled ticket not in ready', !kitchen.data?.ready?.some((t) => t.id === tab2.data.id));

// cleanup: settle the still-open tab so the demo tenant stays tidy
await api(`/orders/${tab.data.id}/settle`, { method: 'POST', token, body: {} });

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);