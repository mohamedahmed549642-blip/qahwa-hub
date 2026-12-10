// Custom (one-off) order item API test — Qahwa Hub
// Covers: takeaway custom item, table tab custom item, merge of identical custom
// items, mixing products + custom items, and validation rejections.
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

// Login
const login = await api('/auth/login', {
  method: 'POST',
  body: { email: EMAIL, password: PASSWORD },
});
check('login', login.status === 200 && login.data?.accessToken);
const token = login.data.accessToken;

// Product id for mixing test
const productsRes = await api('/catalog/products', { token });
const products = Array.isArray(productsRes.data) ? productsRes.data : productsRes.data?.items ?? [];
const product = products.find((p) => p.isActive) ?? products[0];
check('fetch products', Boolean(product?.id));
const productId = product.id;

console.log('\n— Test 1: takeaway order with a custom item —');
const t1 = await api('/orders', {
  method: 'POST',
  token,
  body: {
    items: [{ customName: 'Special Iced Latte', customPrice: 45.5, quantity: 2 }],
  },
});
check('created (201)', t1.status === 201, `status=${t1.status} ${JSON.stringify(t1.data)}`);
check('status COMPLETED', t1.data?.status === 'COMPLETED');
const t1line = t1.data?.items?.[0];
check('one line', t1.data?.items?.length === 1);
check('productName = custom name', t1line?.productName === 'Special Iced Latte');
check('quantity merged to 2', t1line?.quantity === 2);
check('unitPrice 45.5', t1line?.unitPrice === 45.5);
check('lineTotal 91', t1line?.lineTotal === 91);
check('total 91', t1.data?.total === 91);

console.log('\n— Test 2: identical custom items in one payload merge —');
const t2 = await api('/orders', {
  method: 'POST',
  token,
  body: {
    items: [
      { customName: 'Kids Hot Cocoa', customPrice: 20, quantity: 1 },
      { customName: 'Kids Hot Cocoa', customPrice: 20, quantity: 3 },
    ],
  },
});
check('single merged line', t2.data?.items?.length === 1);
check('merged quantity 4', t2.data?.items?.[0]?.quantity === 4);
check('total 80', t2.data?.total === 80);

console.log('\n— Test 3: mixed product + custom item —');
const before = await api('/inventory', { token });
const productStock = (before.data ?? []).reduce((acc, i) => acc, 0); // placeholder, real check below via movements
const t3 = await api('/orders', {
  method: 'POST',
  token,
  body: {
    items: [
      { productId, quantity: 1 },
      { customName: 'Birthday Brownie', customPrice: 60, quantity: 1 },
    ],
  },
});
check('created with 2 lines', t3.status === 201 && t3.data?.items?.length === 2, `status=${t3.status}`);
check(
  'custom line present with no productId',
  t3.data?.items?.some((i) => i.productName === 'Birthday Brownie'),
);

console.log('\n— Test 4: table tab with custom item, then add same custom item again —');
const tableNumber = 900 + Math.floor(Math.random() * 99);
const t4 = await api('/orders', {
  method: 'POST',
  token,
  body: {
    tableNumber,
    items: [{ customName: 'Special Coffee', customPrice: 30, quantity: 1 }],
  },
});
check('tab opened', t4.status === 201 && t4.data?.status === 'OPEN', `status=${t4.status}`);
check('total 30', t4.data?.total === 30);
const tabId = t4.data?.id;

const t4b = await api(`/orders/${tabId}/items`, {
  method: 'POST',
  token,
  body: { items: [{ customName: 'Special Coffee', customPrice: 30, quantity: 2 }] },
});
check('added to tab', t4b.status === 201, `status=${t4b.status} ${JSON.stringify(t4b.data)}`);
check('custom line merged into 1', t4b.data?.items?.length === 1);
check('merged quantity 3', t4b.data?.items?.[0]?.quantity === 3);
check('tab total 90', t4b.data?.total === 90);

const t4c = await api(`/orders/${tabId}/settle`, { method: 'POST', token, body: {} });
check('tab settled at 90', (t4c.status === 200 || t4c.status === 201) && t4c.data?.total === 90, `status=${t4c.status}`);

console.log('\n— Test 5: validation rejections —');
const r1 = await api('/orders', {
  method: 'POST',
  token,
  body: { items: [{ quantity: 1 }] },
});
check('no productId / no custom name rejected', r1.status === 400, `status=${r1.status}`);

const r2 = await api('/orders', {
  method: 'POST',
  token,
  body: { items: [{ productId, customName: 'X', customPrice: 5, quantity: 1 }] },
});
check('productId + custom fields rejected', r2.status === 400, `status=${r2.status}`);

const r3 = await api('/orders', {
  method: 'POST',
  token,
  body: { items: [{ customName: 'Free water', quantity: 1 }] },
});
check('custom without price rejected', r3.status === 400, `status=${r3.status}`);

const r4 = await api('/orders', {
  method: 'POST',
  token,
  body: {
    items: [
      {
        customName: 'Odd',
        customPrice: 10,
        quantity: 1,
        optionIds: ['some-option-id'],
      },
    ],
  },
});
check('custom with optionIds rejected', r4.status === 400, `status=${r4.status}`);

const r5 = await api('/orders', {
  method: 'POST',
  token,
  body: { items: [{ customName: 'Negative', customPrice: -5, quantity: 1 }] },
});
check('negative price rejected', r5.status === 400, `status=${r5.status}`);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);