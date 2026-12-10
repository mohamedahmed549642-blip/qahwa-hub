// Seed: subscription plans + a demo cafe with menu, inventory, recipes, and a week of orders.
// Demo login: demo@qahwahub.com / Demo123!

import { PrismaClient, Role, StockMovementType } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function seedPlans() {
  const plans = [
    { code: "STARTER", name: "Starter", price: 499, maxEmployees: 2, features: "One branch; POS; Menu management; Basic sales reports; 2 employee accounts" },
    { code: "PROFESSIONAL", name: "Professional", price: 899, maxEmployees: 5, features: "Everything in Starter; Inventory and recipes; Expenses; Employee management; Advanced reports; 5 employee accounts" },
    { code: "BUSINESS", name: "Business", price: 1499, maxEmployees: 15, features: "Everything in Professional; Multiple branches; Centralized reporting; Priority support" },
  ];
  for (const plan of plans) {
    await prisma.plan.upsert({
      where: { code: plan.code },
      update: plan,
      create: plan,
    });
  }
}

async function seedDemoCafe() {
  const existing = await prisma.user.findUnique({ where: { email: "demo@qahwahub.com" } });
  if (existing) {
    console.log("Demo cafe already seeded — skipping.");
    return;
  }

  const professional = await prisma.plan.findUniqueOrThrow({ where: { code: "PROFESSIONAL" } });

  const passwordHash = await bcrypt.hash("Demo123!", 10);
  const owner = await prisma.user.create({
    data: {
      email: "demo@qahwahub.com",
      passwordHash,
      fullName: "Demo Owner",
    },
  });

  const tenant = await prisma.tenant.create({
    data: {
      businessName: "Qahwa Hub Demo Cafe",
      currency: "EGP",
      phone: "+20 100 000 0000",
      address: "12 Talaat Harb St, Downtown, Cairo",
      receiptFooter: "Thank you for visiting! Come back soon.",
      planId: professional.id,
      subscriptionStatus: "TRIAL",
      trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      members: { create: { userId: owner.id, role: Role.OWNER } },
      branches: { create: { name: "Main Branch", isMain: true } },
    },
  });
  const branch = await prisma.branch.findFirstOrThrow({ where: { tenantId: tenant.id } });

  // Categories
  const categoryNames = ["Coffee", "Tea", "Cold Drinks", "Pastries"];
  const categories: Record<string, string> = {};
  for (let i = 0; i < categoryNames.length; i++) {
    const c = await prisma.category.create({
      data: { tenantId: tenant.id, name: categoryNames[i], sortOrder: i },
    });
    categories[c.name] = c.id;
  }

  // Inventory items
  const inventoryData = [
    { name: "Coffee Beans", unit: "kg", quantity: 8, lowStockThreshold: 2 },
    { name: "Milk", unit: "L", quantity: 20, lowStockThreshold: 6 },
    { name: "Tea Leaves", unit: "kg", quantity: 1.5, lowStockThreshold: 0.5 },
    { name: "Sugar", unit: "kg", quantity: 10, lowStockThreshold: 3 },
    { name: "Cups", unit: "pcs", quantity: 400, lowStockThreshold: 100 },
  ];
  const inventory: Record<string, string> = {};
  for (const item of inventoryData) {
    const inv = await prisma.inventoryItem.create({ data: { tenantId: tenant.id, ...item } });
    inventory[item.name] = inv.id;
  }

  // Products + recipes (standard photos shipped in frontend/public/images/products)
  const productData: {
    name: string; price: number; cost: number; category: string; imageUrl: string;
    recipe: { item: string; qty: number }[];
    options?: { name: string; maxSelect?: number; options: { name: string; priceDelta?: number }[] }[];
  }[] = [
    { name: "Espresso", price: 30, cost: 8, category: "Coffee", imageUrl: "/images/products/coffee.svg", recipe: [{ item: "Coffee Beans", qty: 0.018 }, { item: "Cups", qty: 1 }], options: [] },
    { name: "Turkish Coffee", price: 25, cost: 6, category: "Coffee", imageUrl: "/images/products/coffee.svg", recipe: [{ item: "Coffee Beans", qty: 0.015 }, { item: "Cups", qty: 1 }], options: [] },
    {
      name: "Cappuccino", price: 55, cost: 14, category: "Coffee", imageUrl: "/images/products/coffee.svg",
      recipe: [{ item: "Coffee Beans", qty: 0.018 }, { item: "Milk", qty: 0.15 }, { item: "Cups", qty: 1 }],
      options: [{ name: "Add-ons", maxSelect: 3, options: [{ name: "Extra shot", priceDelta: 8 }, { name: "Caramel", priceDelta: 5 }] }],
    },
    {
      name: "Latte", price: 60, cost: 15, category: "Coffee", imageUrl: "/images/products/coffee.svg",
      recipe: [{ item: "Coffee Beans", qty: 0.018 }, { item: "Milk", qty: 0.2 }, { item: "Cups", qty: 1 }],
      options: [
        { name: "Milk", maxSelect: 1, options: [{ name: "Full fat" }, { name: "Half fat" }, { name: "No milk" }] },
        { name: "Add-ons", maxSelect: 3, options: [{ name: "Caramel", priceDelta: 5 }, { name: "Extra shot", priceDelta: 8 }, { name: "Vanilla", priceDelta: 5 }] },
      ],
    },
    {
      name: "Tea", price: 20, cost: 4, category: "Tea", imageUrl: "/images/products/tea.svg",
      recipe: [{ item: "Tea Leaves", qty: 0.005 }, { item: "Sugar", qty: 0.01 }, { item: "Cups", qty: 1 }],
      options: [{ name: "Sugar", maxSelect: 1, options: [{ name: "None" }, { name: "Light" }, { name: "Normal" }] }],
    },
    { name: "Iced Tea", price: 35, cost: 7, category: "Cold Drinks", imageUrl: "/images/products/iced-drink.svg", recipe: [{ item: "Tea Leaves", qty: 0.006 }, { item: "Cups", qty: 1 }], options: [] },
    {
      name: "Iced Latte", price: 65, cost: 16, category: "Cold Drinks", imageUrl: "/images/products/iced-drink.svg",
      recipe: [{ item: "Coffee Beans", qty: 0.018 }, { item: "Milk", qty: 0.2 }, { item: "Cups", qty: 1 }],
      options: [{ name: "Add-ons", maxSelect: 3, options: [{ name: "Caramel", priceDelta: 5 }, { name: "Vanilla", priceDelta: 5 }] }],
    },
    { name: "Croissant", price: 35, cost: 12, category: "Pastries", imageUrl: "/images/products/croissant.svg", recipe: [], options: [] },
    { name: "Cheesecake", price: 70, cost: 28, category: "Pastries", imageUrl: "/images/products/cake.svg", recipe: [], options: [] },
  ];
  const products: { id: string; name: string; price: number; recipe: { item: string; qty: number }[] }[] = [];
  for (let i = 0; i < productData.length; i++) {
    const p = productData[i];
    const created = await prisma.product.create({
      data: {
        tenantId: tenant.id,
        categoryId: categories[p.category],
        name: p.name,
        price: p.price,
        cost: p.cost,
        imageUrl: p.imageUrl,
        sortOrder: i,
      },
    });
    for (const r of p.recipe) {
      await prisma.recipe.create({
        data: { productId: created.id, inventoryItemId: inventory[r.item], quantityPerUnit: r.qty },
      });
    }
    for (const g of p.options ?? []) {
      await prisma.productOptionGroup.create({
        data: {
          productId: created.id,
          name: g.name,
          maxSelect: g.maxSelect ?? 1,
          options: {
            create: g.options.map((o, i) => ({ name: o.name, priceDelta: o.priceDelta ?? 0, sortOrder: i })),
          },
        },
      });
    }
    products.push({ id: created.id, name: p.name, price: p.price, recipe: p.recipe });
  }

  // A week of orders so the dashboard has data
  let orderNumber = 0;
  for (let dayOffset = 6; dayOffset >= 0; dayOffset--) {
    const ordersToday = 4 + Math.floor(Math.random() * 5);
    for (let o = 0; o < ordersToday; o++) {
      orderNumber++;
      const itemCount = 1 + Math.floor(Math.random() * 3);
      const chosen: Record<string, number> = {};
      for (let k = 0; k < itemCount; k++) {
        const pick = products[Math.floor(Math.random() * products.length)];
        chosen[pick.id] = (chosen[pick.id] || 0) + 1;
      }
      const items = Object.entries(chosen).map(([productId, quantity]) => {
        const product = products.find((p) => p.id === productId)!;
        return {
          productId,
          productName: product.name,
          unitPrice: product.price,
          quantity,
          lineTotal: product.price * quantity,
        };
      });
      const subtotal = items.reduce((sum, i) => sum + i.lineTotal, 0);
      const createdAt = new Date(Date.now() - dayOffset * 24 * 60 * 60 * 1000);
      createdAt.setHours(9 + Math.floor(Math.random() * 12), Math.floor(Math.random() * 60), 0, 0);

      const order = await prisma.order.create({
        data: {
          tenantId: tenant.id,
          branchId: branch.id,
          orderNumber,
          subtotal,
          total: subtotal,
          createdById: owner.id,
          createdAt,
          items: { create: items },
          payment: { create: { tenantId: tenant.id, amount: subtotal, createdAt } },
        },
      });

      // Stock movements for recipe ingredients
      for (const item of items) {
        const product = products.find((p) => p.id === item.productId)!;
        for (const r of product.recipe) {
          await prisma.stockMovement.create({
            data: {
              tenantId: tenant.id,
              inventoryItemId: inventory[r.item],
              type: StockMovementType.SALE,
              quantity: -(r.qty * item.quantity),
              orderId: order.id,
              createdById: owner.id,
              createdAt,
            },
          });
        }
      }
    }
  }

  // Expenses
  await prisma.expense.createMany({
    data: [
      { tenantId: tenant.id, category: "Rent", description: "Monthly shop rent", amount: 8000, expenseDate: new Date(), createdById: owner.id },
      { tenantId: tenant.id, category: "Supplies", description: "Milk delivery", amount: 1200, expenseDate: new Date(), createdById: owner.id },
      { tenantId: tenant.id, category: "Salaries", description: "Barista salary", amount: 4500, expenseDate: new Date(Date.now() - 86400000), createdById: owner.id },
    ],
  });

  console.log("Demo cafe seeded: demo@qahwahub.com / Demo123!");
}

async function main() {
  await seedPlans();
  await seedDemoCafe();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });