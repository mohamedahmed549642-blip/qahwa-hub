// Editable categories API test — Qahwa Hub
// Covers: rename, partial update (name only / sortOrder only), reorder via
// sortOrder, empty-body rejection, and create-with-order.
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

async function listCats(token) {
  const res = await api('/catalog/categories', { token });
  return res.data ?? [];
}

const login = await api('/auth/login', { method: 'POST', body: { email: EMAIL, password: PASSWORD } });
check('login', login.status === 200 && login.data?.accessToken);
const token = login.data.accessToken;

console.log('\n— Test 1: create category with order, rename it, change order —');
const created = await api('/catalog/categories', {
  method: 'POST',
  token,
  body: { name: 'Test Extras', sortOrder: 50 },
});
check('created with sortOrder', created.status === 201 && created.data?.sortOrder === 50, JSON.stringify(created.data));

const renamed = await api(`/catalog/categories/${created.data.id}`, {
  method: 'PATCH',
  token,
  body: { name: 'Test Extras 2' },
});
check('rename keeps order (partial name-only update)', renamed.status === 200 && renamed.data?.sortOrder === 50 && renamed.data?.name === 'Test Extras 2', JSON.stringify(renamed.data));

const reordered = await api(`/catalog/categories/${created.data.id}`, {
  method: 'PATCH',
  token,
  body: { sortOrder: 0 },
});
check('sortOrder-only update keeps name', reordered.status === 200 && reordered.data?.name === 'Test Extras 2' && reordered.data?.sortOrder === 0, JSON.stringify(reordered.data));

let cats = await listCats(token);
// Tie at order 0 with "Coffee" — alphabetical tiebreak puts Coffee first.
check(
  'appears right after tie at order 0',
  cats.findIndex((c) => c.name === 'Test Extras 2') === 1,
  cats.map((c) => c.name).join(','),
);

console.log('\n— Test 2: reindex flow (what the ↑/↓ buttons do) —');
// Simulate the frontend move: reindex everyone to their position.
await Promise.all(cats.map((c, i) => api(`/catalog/categories/${c.id}`, { method: 'PATCH', token, body: { sortOrder: i } })));
cats = await listCats(token);
check('list is 0..n-1 after reindex', cats.every((c, i) => c.sortOrder === i), cats.map((c) => c.sortOrder).join(','));

console.log('\n— Test 3: validation —');
const empty = await api(`/catalog/categories/${created.data.id}`, { method: 'PATCH', token, body: {} });
check('empty body rejected', empty.status === 400, `status=${empty.status}`);

const blank = await api(`/catalog/categories/${created.data.id}`, { method: 'PATCH', token, body: { name: '' } });
check('blank name rejected', blank.status === 400, `status=${blank.status}`);

const negOrder = await api(`/catalog/categories/${created.data.id}`, {
  method: 'PATCH',
  token,
  body: { sortOrder: -1 },
});
check('negative order rejected', negOrder.status === 400, `status=${negOrder.status}`);

console.log('\n— Cleanup: delete test category —');
const del = await api(`/catalog/categories/${created.data.id}`, { method: 'DELETE', token });
check('deleted', del.status === 200 && del.data?.deleted === true);
cats = await listCats(token);
check('gone from list', !cats.some((c) => c.id === created.data.id));
check('demo categories intact', cats.some((c) => c.name === 'Coffee'), cats.map((c) => c.name).join(','));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);