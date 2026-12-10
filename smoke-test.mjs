// Throwaway end-to-end smoke test against the running backend (port 4000).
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
  // 1. Login as seeded demo owner
  const login = await req('POST', '/auth/login', { email: 'demo@wassally.com', password: 'Demo123!' });
  assert(login.status === 201 || login.status === 200, `login as demo (${login.status})`);
  const token = login.json?.accessToken;
  assert(!!token, 'accessToken present');
  console.log('   user:', login.json?.user?.email, '| business:', login.json?.user?.businessName);

  // 2. Me endpoint
  const me = await req('GET', '/auth/me', null, token);
  assert(me.status === 200 && me.json?.email === 'demo@wassally.com', `auth/me (${me.status})`);

  // 3. Dashboard report
  const dash = await req('GET', '/reports/dashboard', null, token);
  assert(dash.status === 200 && !!dash.json, `dashboard (${dash.status})`);
  console.log('   dashboard:', JSON.stringify(dash.json).slice(0, 160));

  // 4. Products list
  const products = await req('GET', '/catalog/products', null, token);
  assert(products.status === 200 && Array.isArray(products.json), `products list (${products.status})`);
  const product = products.json?.[0];
  assert(!!product, 'at least one seeded product');
  console.log('   product:', product?.name, 'price:', product?.price);

  // 5. Create an order
  const order = await req('POST', '/orders', { items: [{ productId: product.id, quantity: 2 }] }, token);
  assert(order.status === 201, `create order (${order.status})`);
  console.log('   order:', order.json?.id, 'total:', order.json?.total);

  // 6. Order detail (used by receipt page)
  const detail = await req('GET', `/orders/${order.json?.id}`, null, token);
  assert(detail.status === 200 && detail.json?.id === order.json?.id, `order detail (${detail.status})`);

  // 7. Orders list
  const orders = await req('GET', '/orders', null, token);
  assert(orders.status === 200, `orders list (${orders.status})`);

  // 8. Unauthenticated request must be rejected
  const noAuth = await req('GET', '/catalog/products');
  assert(noAuth.status === 401, `unauthenticated blocked with 401 (${noAuth.status})`);

  // 9. Fresh registration flow (new tenant + user)
  const suffix = Date.now().toString().slice(-6);
  const reg = await req('POST', '/auth/register', {
    email: `smoke${suffix}@wassally.com`,
    password: 'Smoke123!',
    fullName: 'Smoke Tester',
    businessName: 'Smoke Coffee Corner',

  });
  assert(reg.status === 201, `register new business (${reg.status})`);
  const regToken = reg.json?.accessToken;
  assert(!!regToken, 'registration returns token');
  const myBiz = await req('GET', '/tenants/me', null, regToken);
  assert(myBiz.status === 200 && myBiz.json?.businessName === 'Smoke Coffee Corner', `new tenant profile (${myBiz.status})`);

  console.log(failed ? 'SMOKE_TEST_FAILED' : 'SMOKE_TEST_PASSED');
  process.exit(failed ? 1 : 0);
})();