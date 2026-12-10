import { Injectable } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  /** Daily dashboard: today's numbers + 7-day trend + top products + low stock. */
  async getDashboard(tenantId: string) {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekStart = new Date(todayStart.getTime() - 6 * DAY_MS);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [ordersWeek, paymentsWeek, paymentsMonth, expensesToday, expensesMonth, inventoryItems] =
      await Promise.all([
        this.prisma.order.findMany({
          where: { tenantId, status: OrderStatus.COMPLETED, createdAt: { gte: weekStart } },
          select: { createdAt: true, items: { select: { productName: true, quantity: true } } },
        }),
        // Money figures count payments actually received (unpaid orders are not sales yet)
        this.prisma.payment.findMany({
          where: {
            tenantId,
            createdAt: { gte: weekStart },
            order: { status: OrderStatus.COMPLETED },
          },
          select: { amount: true, createdAt: true },
        }),
        this.prisma.payment.aggregate({
          where: {
            tenantId,
            createdAt: { gte: monthStart },
            order: { status: OrderStatus.COMPLETED },
          },
          _sum: { amount: true },
        }),
        this.prisma.expense.aggregate({
          where: { tenantId, expenseDate: { gte: todayStart } },
          _sum: { amount: true },
        }),
        this.prisma.expense.aggregate({
          where: { tenantId, expenseDate: { gte: monthStart } },
          _sum: { amount: true },
        }),
        this.prisma.inventoryItem.findMany({
          where: { tenantId },
          select: { quantity: true, lowStockThreshold: true, name: true, unit: true },
        }),
      ]);

    const todayOrders = ordersWeek.filter((o) => o.createdAt >= todayStart);
    const todayPayments = paymentsWeek.filter((p) => p.createdAt >= todayStart);
    const todaySales = round2(todayPayments.reduce((sum, p) => sum + Number(p.amount), 0));
    const weekSales = round2(paymentsWeek.reduce((sum, p) => sum + Number(p.amount), 0));

    // Money received per day for the last 7 days (order counts follow order dates)
    const salesByDay: { date: string; total: number; orders: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const dayStart = new Date(todayStart.getTime() - i * DAY_MS);
      const dayEnd = new Date(dayStart.getTime() + DAY_MS);
      const dayOrders = ordersWeek.filter((o) => o.createdAt >= dayStart && o.createdAt < dayEnd);
      const dayPayments = paymentsWeek.filter(
        (p) => p.createdAt >= dayStart && p.createdAt < dayEnd,
      );
      salesByDay.push({
        date: dayStart.toISOString().slice(0, 10),
        total: round2(dayPayments.reduce((sum, p) => sum + Number(p.amount), 0)),
        orders: dayOrders.length,
      });
    }

    // Top products over the last 7 days
    const productTotals = new Map<string, { quantity: number; revenue: number }>();
    for (const order of ordersWeek) {
      for (const item of order.items) {
        const entry = productTotals.get(item.productName) ?? { quantity: 0, revenue: 0 };
        entry.quantity += item.quantity;
        productTotals.set(item.productName, entry);
      }
    }
    const topProducts = [...productTotals.entries()]
      .map(([name, v]) => ({ name, quantity: v.quantity }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    const lowStockItems = inventoryItems
      .filter((i) => Number(i.quantity) <= Number(i.lowStockThreshold))
      .map((i) => ({ name: i.name, unit: i.unit, quantity: Number(i.quantity) }));

    return {
      todaySales,
      todayOrdersCount: todayOrders.length,
      avgOrderValue:
        todayPayments.length > 0 ? round2(todaySales / todayPayments.length) : 0,
      todayExpenses: round2(Number(expensesToday._sum.amount ?? 0)),
      weekSales,
      monthSales: round2(Number(paymentsMonth._sum.amount ?? 0)),
      monthExpenses: round2(Number(expensesMonth._sum.amount ?? 0)),
      salesByDay,
      topProducts,
      lowStockCount: lowStockItems.length,
      lowStockItems,
    };
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}