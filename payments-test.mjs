// End-to-end test for the payment features: cash calculator (cash received / change)
// and unpaid orders (settle now, record the money later on the Payments-due page).
const BASE = 'http://localhost:4000/api';

async function req(method, path, body, token) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

let failed = 0;
function ok(cond, label) {
  console.log(cond ? `  ✅ ${label}` : `  ❌ ${label}`);
  if (!cond) failed++;
}

(async () => {
  // ---- Login ----
  const login = await req('POST', '/auth/login', { email: 'demo@qahwahub.com', password: 'Demo123!' });
  const token = login.json?.accessToken;
  ok(!!token, 'login');
  const kitchenLogin = await req('POST', '/auth/login', { email: 'kitchen@qahwahub.com', password: 'Kitchen123!' });
  const kitchenToken = kitchenLogin.json?.accessToken;

  const products = await req('GET', '/catalog/products', undefined, token);
  const product = products.json?.[0];
  ok(!!product, 'fetch products');

  // ---- Test 1: settle a table tab as UNPAID with a customer name ----
  const T1 = 20;
  let r = await req('POST', '/orders', { items: [{ productId: product.id, quantity: 2 }], tableNumber: T1 }, token);
  ok(r.status === 201, `open tab on table ${T1} (${r.status})`);
  const tab1 = r.json;
  const expectedTotal = Number(tab1.total);

  r = await req('POST', `/orders/${tab1.id}/settle`, { paid: false, customerName: 'Ahmed' }, token);
  ok(r.status === 201 || r.status === 200, `settle as unpaid (${r.status})`);
  ok(r.json?.status === 'COMPLETED', 'unpaid settle completes the order');
  ok(r.json?.payment === null, 'no payment recorded yet');
  ok(r.json?.customerName === 'Ahmed', 'customer name stored');

  let unpaid = await req('GET', '/orders/unpaid', undefined, token);
  ok(unpaid.status === 200 && Array.isArray(unpaid.json), `unpaid list (${unpaid.status})`);
  const inList = unpaid.json?.find((o) => o.id === tab1.id);
  ok(!!inList, 'unpaid order appears in Payments-due list');
  ok(inList?.customerName === 'Ahmed' && inList?.total === expectedTotal, 'unpaid row shows customer + total');

  // ---- Test 2: record the money later (cash received + change) ----
  r = await req('POST', `/orders/${tab1.id}/pay`, { cashReceived: expectedTotal + 25 }, token);
  ok(r.status === 201 || r.status === 200, `record payment (${r.status})`);
  ok(r.json?.payment?.amount === expectedTotal, 'payment amount = order total');
  ok(r.json?.payment?.cashReceived === expectedTotal + 25, 'cash received stored');
  ok(r.json?.payment?.changeGiven === 25, 'change computed (25)');

  unpaid = await req('GET', '/orders/unpaid', undefined, token);
  ok(!unpaid.json?.some((o) => o.id === tab1.id), 'paid order removed from unpaid list');

  r = await req('POST', `/orders/${tab1.id}/pay`, {}, token);
  ok(r.status === 400, `double pay rejected (${r.status})`);

  // ---- Test 3: cash calculator on a normal settle ----
  const T2 = 21;
  r = await req('POST', '/orders', { items: [{ productId: product.id, quantity: 1 }], tableNumber: T2 }, token);
  const tab2 = r.json;
  r = await req('POST', `/orders/${tab2.id}/settle`, { cashReceived: Number(tab2.total) - 1 }, token);
  ok(r.status === 400, `settle with less cash than total rejected (${r.status})`);
  r = await req('POST', `/orders/${tab2.id}/settle`, { cashReceived: Number(tab2.total) + 10.5 }, token);
  ok(r.status === 201 || r.status === 200, `settle with cash received (${r.status})`);
  ok(r.json?.payment?.changeGiven === 10.5, 'change computed on settle (10.5)');
  ok(r.json?.payment?.cashReceived === Number(tab2.total) + 10.5, 'cash received stored on settle');

  // ---- Test 4: takeaway unpaid, then exact payment ----
  r = await req('POST', '/orders', { items: [{ productId: product.id, quantity: 3 }], paid: false, customerName: 'Sara' }, token);
  ok(r.status === 201, `takeaway unpaid created (${r.status})`);
  const takeaway = r.json;
  ok(takeaway?.payment === null, 'takeaway unpaid has no payment');
  ok(takeaway?.customerName === 'Sara', 'takeaway customer name stored');

  unpaid = await req('GET', '/orders/unpaid', undefined, token);
  ok(unpaid.json?.some((o) => o.id === takeaway.id), 'takeaway unpaid in list');

  r = await req('POST', `/orders/${takeaway.id}/pay`, {}, token);
  ok(r.status === 201 || r.status === 200, `record exact payment (${r.status})`);
  ok(r.json?.payment?.amount === Number(takeaway.total), 'exact payment amount = total');
  ok(r.json?.payment?.cashReceived === null, 'no cash received when not provided');

  unpaid = await req('GET', '/orders/unpaid', undefined, token);
  ok(Array.isArray(unpaid.json) && unpaid.json.length === 0, 'unpaid list empty at the end');

  // ---- Test 5: takeaway with insufficient cash rejected ----
  r = await req('POST', '/orders', { items: [{ productId: product.id, quantity: 1 }], cashReceived: 1 }, token);
  ok(r.status === 400, `takeaway with insufficient cash rejected (${r.status})`);

  // ---- Test 6: kitchen role locked out ----
  r = await req('GET', '/orders/unpaid', undefined, kitchenToken);
  ok(r.status === 403, `kitchen GET /orders/unpaid -> 403 (${r.status})`);
  r = await req('POST', `/orders/${tab1.id}/pay`, {}, kitchenToken);
  ok(r.status === 403, `kitchen POST /orders/:id/pay -> 403 (${r.status})`);

  // ---- Orders list carries the paid flag ----
  const list = await req('GET', '/orders', undefined, token);
  ok(list.status === 200 && list.json?.orders?.every((o) => typeof o.paid === 'boolean'), 'orders list has paid flag');

  const dash = await req('GET', '/reports/dashboard', undefined, token);
  ok(dash.status === 200 && typeof dash.json?.todaySales === 'number', 'dashboard still works');

  console.log(failed === 0 ? 'PAYMENTS_TEST_PASSED' : `PAYMENTS_TEST_FAILED (${failed} failures)`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('payments-test crashed:', e);
  process.exit(1);
});