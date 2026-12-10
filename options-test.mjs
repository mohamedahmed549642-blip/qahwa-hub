// API test: product options in orders (price deltas, optionsText, merging, table tabs).
const API = 'http://localhost:4000/api';
let passed = 0;

function assert(cond, label) {
  if (!cond) {
    console.error(`FAIL: ${label}`);
    process.exit(1);
  }
  passed++;
  console.log(`ok: ${label}`);
}

async function main() {
  const login = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'demo@qahwahub.com', password: 'Demo123!' }),
  }).then((r) => r.json());
  const auth = { Authorization: `Bearer ${login.accessToken}`, 'Content-Type': 'application/json' };

  const products = await fetch(`${API}/catalog/products`, { headers: auth }).then((r) => r.json());
  const latte = products.find((p) => p.name === 'Latte');
  const espresso = products.find((p) => p.name === 'Espresso');
  const milkGroup = latte.optionGroups.find((g) => g.name === 'Milk');
  const addonsGroup = latte.optionGroups.find((g) => g.name === 'Add-ons');
  const fullFat = milkGroup.options.find((o) => o.name === 'Full fat');
  const caramel = addonsGroup.options.find((o) => o.name === 'Caramel');
  const extraShot = addonsGroup.options.find((o) => o.name === 'Extra shot');

  // 1. Instant order: two Latte variants stay separate lines, deltas applied
  const order = await fetch(`${API}/orders`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      items: [
        { productId: latte.id, quantity: 1, optionIds: [fullFat.id, caramel.id] },
        { productId: latte.id, quantity: 1, optionIds: [caramel.id, extraShot.id] },
        { productId: espresso.id, quantity: 2 },
      ],
    }),
  }).then((r) => r.json());

  assert(order.items.length === 3, 'same product with different options creates separate lines');
  const latte1 = order.items.find((i) => i.optionsText === 'Full fat, Caramel');
  const latte2 = order.items.find((i) => i.optionsText === 'Caramel, Extra shot');
  const plainEspresso = order.items.find((i) => i.productName === 'Espresso');
  assert(latte1 && latte1.unitPrice === 65, 'Latte Full fat + Caramel = 65 EGP');
  assert(latte2 && latte2.unitPrice === 73, 'Latte Caramel + Extra shot = 73 EGP');
  assert(plainEspresso && plainEspresso.optionsText === null, 'no options -> optionsText null');
  assert(order.subtotal === 65 + 73 + 60, 'subtotal includes option deltas (198)');
  assert(order.status === 'COMPLETED' && order.payment, 'takeaway order completed with payment');

  // 2. Same product + same options in one payload merges into one line
  const merged = await fetch(`${API}/orders`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      items: [
        { productId: latte.id, quantity: 1, optionIds: [caramel.id] },
        { productId: latte.id, quantity: 2, optionIds: [caramel.id] },
      ],
    }),
  }).then((r) => r.json());
  assert(merged.items.length === 1 && merged.items[0].quantity === 3, 'same product+options merge into one line');
  assert(merged.items[0].unitPrice === 65, 'merged line keeps option-adjusted unit price');

  // 3. Unknown option id is rejected
  const bad = await fetch(`${API}/orders`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      items: [{ productId: latte.id, quantity: 1, optionIds: ['not-a-real-option'] }],
    }),
  });
  assert(bad.status === 400, 'unknown option id rejected with 400');

  // 3b. Selecting more than maxSelect from one group is rejected
  const halfFat = milkGroup.options.find((o) => o.name === 'Half fat');
  const tooMany = await fetch(`${API}/orders`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      items: [{ productId: latte.id, quantity: 1, optionIds: [fullFat.id, halfFat.id] }],
    }),
  });
  assert(tooMany.status === 400, 'exceeding maxSelect rejected with 400');

  // 4. Open a table tab with options, then add items that merge by product+optionsText
  const table = 15 + Math.floor(Math.random() * 40);
  const tab = await fetch(`${API}/orders`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      tableNumber: table,
      items: [{ productId: latte.id, quantity: 1, optionIds: [fullFat.id] }],
    }),
  }).then((r) => r.json());
  assert(tab.status === 'OPEN' && tab.items[0].optionsText === 'Full fat', 'table tab opened with options snapshot');

  const added = await fetch(`${API}/orders/${tab.id}/items`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      items: [
        { productId: latte.id, quantity: 1, optionIds: [fullFat.id] },
        { productId: latte.id, quantity: 1, optionIds: [caramel.id] },
      ],
    }),
  }).then((r) => r.json());
  assert(added.items.length === 2, 'add-items keeps separate lines per optionsText');
  const mergedLine = added.items.find((i) => i.optionsText === 'Full fat');
  const newLine = added.items.find((i) => i.optionsText === 'Caramel');
  assert(mergedLine && mergedLine.quantity === 2, 'same product+options merges into existing tab line');
  assert(newLine && newLine.unitPrice === 65, 'new options line gets delta price');
  assert(added.subtotal === 120 + 65, 'tab subtotal recomputed (185)');

  // 5. Settle the tab with a discount
  const settled = await fetch(`${API}/orders/${tab.id}/settle`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({ discount: 5 }),
  }).then((r) => r.json());
  assert(settled.status === 'COMPLETED' && settled.total === 180, 'tab settled with discount -> 180');

  // 6. Cancel another tab (stock restore path with options)
  const table2 = 60 + Math.floor(Math.random() * 30);
  const tab2 = await fetch(`${API}/orders`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      tableNumber: table2,
      items: [{ productId: espresso.id, quantity: 1 }],
    }),
  }).then((r) => r.json());
  const canceled = await fetch(`${API}/orders/${tab2.id}/cancel`, { method: 'POST', headers: auth }).then((r) => r.json());
  assert(canceled.status === 'CANCELED', 'tab canceled');

  // 7. Option group management: create + delete on a product
  const group = await fetch(`${API}/catalog/products/${espresso.id}/option-groups`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({ name: 'Size', maxSelect: 1, options: [{ name: 'Single' }, { name: 'Double', priceDelta: 10 }] }),
  }).then((r) => r.json());
  assert(group.options.length === 2 && group.maxSelect === 1, 'option group created via API');

  const del = await fetch(`${API}/catalog/option-groups/${group.id}`, { method: 'DELETE', headers: auth }).then((r) => r.json());
  assert(del.deleted === true, 'option group deleted via API');

  console.log(`\nAll ${passed} option assertions passed.`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});