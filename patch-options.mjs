// One-off: add option groups to the already-seeded demo products via the API.
const API = 'http://localhost:4000/api';

async function main() {
  const login = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'demo@qahwahub.com', password: 'Demo123!' }),
  }).then((r) => r.json());
  const token = login.accessToken;
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const products = await fetch(`${API}/catalog/products`, { headers: auth }).then((r) => r.json());
  const byName = Object.fromEntries(products.map((p) => [p.name, p]));
  console.log('Latte optionGroups before:', JSON.stringify(byName.Latte.optionGroups));

  const groups = {
    Latte: [
      { name: 'Milk', maxSelect: 1, options: [{ name: 'Full fat' }, { name: 'Half fat' }, { name: 'No milk' }] },
      { name: 'Add-ons', maxSelect: 3, options: [{ name: 'Caramel', priceDelta: 5 }, { name: 'Extra shot', priceDelta: 8 }, { name: 'Vanilla', priceDelta: 5 }] },
    ],
    Cappuccino: [
      { name: 'Add-ons', maxSelect: 3, options: [{ name: 'Extra shot', priceDelta: 8 }, { name: 'Caramel', priceDelta: 5 }] },
    ],
    'Iced Latte': [
      { name: 'Add-ons', maxSelect: 3, options: [{ name: 'Caramel', priceDelta: 5 }, { name: 'Vanilla', priceDelta: 5 }] },
    ],
    Tea: [
      { name: 'Sugar', maxSelect: 1, options: [{ name: 'None' }, { name: 'Light' }, { name: 'Normal' }] },
    ],
  };

  for (const [productName, groupList] of Object.entries(groups)) {
    const product = byName[productName];
    if (!product) throw new Error(`Product not found: ${productName}`);
    if (product.optionGroups.length > 0) {
      console.log(`${productName}: already has ${product.optionGroups.length} group(s) — skipping`);
      continue;
    }
    for (const group of groupList) {
      const res = await fetch(`${API}/catalog/products/${product.id}/option-groups`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify(group),
      });
      if (!res.ok) throw new Error(`Failed to create group on ${productName}: ${await res.text()}`);
      const created = await res.json();
      console.log(`${productName}: created group "${created.name}" with ${created.options.length} options`);
    }
  }

  const after = await fetch(`${API}/catalog/products`, { headers: auth }).then((r) => r.json());
  const latte = after.find((p) => p.name === 'Latte');
  console.log('Latte optionGroups after:', JSON.stringify(latte.optionGroups, null, 2));
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});