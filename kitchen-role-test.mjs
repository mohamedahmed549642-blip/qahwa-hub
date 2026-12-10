// Kitchen-role access test — Qahwa Hub
// Verifies a KITCHEN user can ONLY use the kitchen display endpoints.
const API = 'http://localhost:4000/api';
const OWNER = { email: 'demo@qahwahub.com', password: 'Demo123!' };
const KITCHEN_EMAIL = 'kitchen@qahwahub.com';
const KITCHEN_PASSWORD = 'Kitchen123!';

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

const ownerLogin = await api('/auth/login', { method: 'POST', body: OWNER });
const ownerToken = ownerLogin.data?.accessToken;
check('owner login', Boolean(ownerToken));

console.log('\n— Setup: create kitchen user (as owner) —');
let kitchenUser = await api('/tenants/me/employees', {
  method: 'POST',
  token: ownerToken,
  body: {
    email: KITCHEN_EMAIL,
    fullName: 'Kitchen Screen',
    password: KITCHEN_PASSWORD,
    role: 'KITCHEN',
  },
});
if (kitchenUser.status === 400 && /already a member/i.test(String(kitchenUser.data?.message))) {
  // Exists from a previous run — that's fine.
  kitchenUser = { status: 201, data: { role: 'KITCHEN' } };
  console.log('  (existing kitchen user re-used)');
}
check('kitchen user created', kitchenUser.status === 201 && kitchenUser.data?.role === 'KITCHEN', JSON.stringify(kitchenUser.data));

console.log('\n— Kitchen user can use the kitchen display —');
const kLogin = await api('/auth/login', {
  method: 'POST',
  body: { email: KITCHEN_EMAIL, password: KITCHEN_PASSWORD },
});
check('kitchen login works', kLogin.status === 200 && kLogin.data?.user?.role === 'KITCHEN', JSON.stringify(kLogin.data?.user));
const kToken = kLogin.data?.accessToken;

const kitchenList = await api('/orders/kitchen', { token: kToken });
check('GET /orders/kitchen → 200', kitchenList.status === 200, `status=${kitchenList.status}`);
check('kitchen list shape ok', Array.isArray(kitchenList.data?.pending) && Array.isArray(kitchenList.data?.ready));

// Kitchen user can mark a ticket ready.
const order = await api('/orders', {
  method: 'POST',
  token: ownerToken,
  body: { items: [{ customName: 'Kitchen Role Test', customPrice: 5, quantity: 1 }] },
});
check('owner creates order for the test', order.status === 201);
const ready = await api(`/orders/${order.data.id}/ready`, { method: 'POST', token: kToken });
check('kitchen user can mark ticket ready', ready.status === 201 && ready.data?.kitchenStatus === 'READY', `status=${ready.status}`);

console.log('\n— Kitchen user is locked out of everything else —');
const cases = [
  ['GET /orders', 'GET', '/orders'],
  ['GET /orders/:id', 'GET', `/orders/${order.data.id}`],
  ['POST /orders (create)', 'POST', '/orders', { items: [{ customName: 'x', customPrice: 1, quantity: 1 }] }],
  ['GET /orders/open-tables', 'GET', '/orders/open-tables'],
  ['GET /catalog/products', 'GET', '/catalog/products'],
  ['GET /catalog/categories', 'GET', '/catalog/categories'],
  ['GET /inventory', 'GET', '/inventory'],
  ['GET /inventory/movements', 'GET', '/inventory/movements'],
  ['GET /reports/dashboard', 'GET', '/reports/dashboard'],
  ['GET /expenses', 'GET', '/expenses'],
  ['GET /tenants/me/employees', 'GET', '/tenants/me/employees'],
  ['POST /orders/:id/settle', 'POST', `/orders/${order.data.id}/settle`, {}],
];
for (const [name, method, path, body] of cases) {
  const res = await api(path, { method, token: kToken, body });
  check(`${name} → 403`, res.status === 403, `status=${res.status}`);
}

const me = await api('/auth/me', { token: kToken });
check(
  'GET /auth/me still works (own account)',
  me.status === 200 && me.data?.memberships?.[0]?.role === 'KITCHEN',
  `status=${me.status} ${JSON.stringify(me.data?.memberships?.[0])}`,
);

console.log('\n— Existing roles unaffected —');
const cashiers = await api('/tenants/me/employees', { token: ownerToken });
check('owner still lists employees', cashiers.status === 200 && Array.isArray(cashiers.data));
const products = await api('/catalog/products', { token: ownerToken });
check('owner still sees products', products.status === 200 && Array.isArray(products.data));
const kListAsOwner = await api('/orders/kitchen', { token: ownerToken });
check('owner still sees kitchen queue', kListAsOwner.status === 200);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);