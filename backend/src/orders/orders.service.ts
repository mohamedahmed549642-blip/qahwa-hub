import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { KitchenStatus, OrderStatus, PaymentMethod, Prisma, StockMovementType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AddItemsDto, CreateOrderDto, OrderItemInputDto, PayOrderDto, SettleOrderDto } from './orders.dto';

const PAGE_SIZE = 20;

type ProductWithRecipe = Prisma.ProductGetPayload<{
  include: { recipeItems: true; optionGroups: { include: { options: true } } };
}>;

type PreparedLine = {
  productId: string | null;
  productName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  optionsText: string | null;
};

/** Merge/lookup key for a line — product lines key on product+options, custom lines on name+price. */
function lineKey(line: {
  productId: string | null;
  productName: string;
  optionsText: string | null;
  unitPrice: number;
}): string {
  return line.productId
    ? `p|${line.productId}|${line.optionsText ?? ''}`
    : `c|${line.productName}|${line.unitPrice}`;
}

@Injectable()
export class OrdersService {
  constructor(private prisma: PrismaService) {}

  /**
   * POS checkout. With tableNumber -> opens a table tab (OPEN, stock deducted,
   * no payment yet). Without -> instant COMPLETED order with cash payment.
   */
  async createOrder(tenantId: string, userId: string, dto: CreateOrderDto) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('An order needs at least one item');
    }

    if (dto.tableNumber) {
      const existing = await this.prisma.order.findFirst({
        where: { tenantId, tableNumber: dto.tableNumber, status: OrderStatus.OPEN },
        select: { id: true },
      });
      if (existing) {
        throw new BadRequestException(`Table ${dto.tableNumber} already has an open order`);
      }
    }

    const { products, lines, subtotal, discount, total } = await this.prepareLines(
      tenantId,
      dto.items,
      dto.discount,
    );

    const isOpenTab = Boolean(dto.tableNumber);

    const order = await this.prisma.$transaction(async (tx) => {
      const orderCount = await tx.order.count({ where: { tenantId } });
      const mainBranch = await tx.branch.findFirst({ where: { tenantId, isMain: true } });

      const created = await tx.order.create({
        data: {
          tenantId,
          branchId: mainBranch?.id,
          orderNumber: orderCount + 1,
          status: isOpenTab ? OrderStatus.OPEN : OrderStatus.COMPLETED,
          subtotal,
          discount,
          total,
          note: dto.note,
          tableNumber: dto.tableNumber,
          createdById: userId,
          customerName: dto.customerName,
          items: { create: lines },
          ...(isOpenTab || dto.paid === false
            ? {}
            : { payment: { create: this.paymentData(tenantId, total, dto.cashReceived) } }),
        },
        include: { items: true, payment: true },
      });

      await this.deductStock(tx, tenantId, userId, created.id, lines, products);

      return created;
    });

    await this.audit(
      tenantId,
      userId,
      isOpenTab ? 'TABLE_OPENED' : 'ORDER_CREATED',
      'Order',
      order.id,
      `#${order.orderNumber}${isOpenTab ? ` — table ${dto.tableNumber}` : ''} — total ${total}`,
    );
    return this.mapOrder(order);
  }

  /** Open table tabs for the POS tables view. */
  async listOpenTables(tenantId: string) {
    const orders = await this.prisma.order.findMany({
      where: { tenantId, status: OrderStatus.OPEN, tableNumber: { not: null } },
      orderBy: { createdAt: 'asc' },
      include: { items: { select: { quantity: true } } },
    });

    return orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      tableNumber: o.tableNumber as number,
      subtotal: Number(o.subtotal),
      discount: Number(o.discount),
      total: Number(o.total),
      itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
      createdAt: o.createdAt,
    }));
  }

  /** Adds items to an open table tab, merging same-product lines and re-computing totals. */
  async addItems(tenantId: string, userId: string, orderId: string, dto: AddItemsDto) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('No items to add');
    }

    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== OrderStatus.OPEN) {
      throw new BadRequestException('Items can only be added to an open table order');
    }

    const { products, lines, subtotal: addedSubtotal } = await this.prepareLines(
      tenantId,
      dto.items,
    );

    const updated = await this.prisma.$transaction(async (tx) => {
      const existingByKey = new Map(
        order.items.map((i) => [
          lineKey({
            productId: i.productId,
            productName: i.productName,
            optionsText: i.optionsText ?? null,
            unitPrice: Number(i.unitPrice),
          }),
          i,
        ]),
      );
      for (const line of lines) {
        const existing = existingByKey.get(lineKey(line));
        if (existing) {
          const quantity = existing.quantity + line.quantity;
          const lineTotal = Math.round(Number(existing.unitPrice) * quantity * 100) / 100;
          await tx.orderItem.update({
            where: { id: existing.id },
            data: { quantity, lineTotal },
          });
        } else {
          await tx.orderItem.create({
            data: {
              orderId: order.id,
              productId: line.productId,
              productName: line.productName,
              unitPrice: line.unitPrice,
              quantity: line.quantity,
              lineTotal: line.lineTotal,
              optionsText: line.optionsText,
            },
          });
        }
      }

      const subtotal = Math.round((Number(order.subtotal) + addedSubtotal) * 100) / 100;
      const total = Math.round((subtotal - Number(order.discount)) * 100) / 100;
      const saved = await tx.order.update({
        where: { id: order.id },
        data: {
          subtotal,
          total,
          // New items arrived — the ticket goes back on the kitchen queue.
          kitchenStatus: KitchenStatus.PENDING,
          kitchenUpdatedAt: new Date(),
        },
        include: { items: true, payment: true },
      });

      await this.deductStock(tx, tenantId, userId, order.id, lines, products);
      return saved;
    });

    const addedCount = lines.reduce((sum, l) => sum + l.quantity, 0);
    await this.audit(
      tenantId,
      userId,
      'ORDER_ITEMS_ADDED',
      'Order',
      order.id,
      `#${order.orderNumber} — added ${addedCount} item(s)`,
    );
    return this.mapOrder(updated);
  }

  /** Closes an open table tab: applies the final discount, marks COMPLETED and records
   *  the payment — or leaves it unpaid (paid=false) for the Payments-due page. */
  async settleOrder(tenantId: string, userId: string, orderId: string, dto: SettleOrderDto) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== OrderStatus.OPEN) {
      throw new BadRequestException('Only open table orders can be settled');
    }

    const discount = Math.round((dto.discount ?? Number(order.discount)) * 100) / 100;
    if (discount > Number(order.subtotal)) {
      throw new BadRequestException('Discount cannot be larger than the order total');
    }
    const total = Math.round((Number(order.subtotal) - discount) * 100) / 100;
    const paid = dto.paid !== false;

    const settled = await this.prisma.order.update({
      where: { id: order.id },
      data: {
        status: OrderStatus.COMPLETED,
        discount,
        total,
        customerName: dto.customerName ?? undefined,
        ...(paid
          ? { payment: { create: this.paymentData(tenantId, total, dto.cashReceived) } }
          : {}),
      },
      include: { items: true, payment: true },
    });

    await this.audit(
      tenantId,
      userId,
      'ORDER_SETTLED',
      'Order',
      order.id,
      `#${order.orderNumber} — total ${total}${paid ? '' : ' — UNPAID'}`,
    );
    return this.mapOrder(settled);
  }

  /** Completed orders with no payment yet — the "Payments due" list. */
  async listUnpaidOrders(tenantId: string) {
    const orders = await this.prisma.order.findMany({
      where: { tenantId, status: OrderStatus.COMPLETED, payment: null },
      orderBy: { createdAt: 'asc' },
      include: {
        _count: { select: { items: true } },
        createdBy: { select: { fullName: true } },
      },
    });

    return orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      tableNumber: o.tableNumber,
      customerName: o.customerName,
      total: Number(o.total),
      itemCount: o._count.items,
      cashierName: o.createdBy?.fullName ?? null,
      createdAt: o.createdAt,
    }));
  }

  /** Records the money for an order that was settled as unpaid (full amount). */
  async payOrder(tenantId: string, userId: string, orderId: string, dto: PayOrderDto) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: { payment: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== OrderStatus.COMPLETED) {
      throw new BadRequestException('Only completed orders can be paid');
    }
    if (order.payment) {
      throw new BadRequestException('This order is already paid');
    }

    const total = Math.round(Number(order.total) * 100) / 100;
    await this.prisma.payment.create({
      data: { orderId: order.id, ...this.paymentData(tenantId, total, dto.cashReceived) },
    });

    await this.audit(
      tenantId,
      userId,
      'ORDER_PAID',
      'Order',
      order.id,
      `#${order.orderNumber} — total ${total}`,
    );
    return this.getOrder(tenantId, order.id);
  }

  /** Cancels an open table tab and restores the ingredients it consumed. */
  async cancelOrder(tenantId: string, userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: { items: { include: { product: { include: { recipeItems: true } } } } },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== OrderStatus.OPEN) {
      throw new BadRequestException('Only open table orders can be canceled');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.CANCELED },
      });

      for (const item of order.items) {
        if (!item.product) continue;
        for (const recipeItem of item.product.recipeItems) {
          const restore = Number(recipeItem.quantityPerUnit) * item.quantity;
          await tx.inventoryItem.update({
            where: { id: recipeItem.inventoryItemId },
            data: { quantity: { increment: restore } },
          });
          await tx.stockMovement.create({
            data: {
              tenantId,
              inventoryItemId: recipeItem.inventoryItemId,
              type: StockMovementType.REFUND,
              quantity: restore,
              orderId: order.id,
              createdById: userId,
            },
          });
        }
      }
    });

    await this.audit(tenantId, userId, 'ORDER_CANCELED', 'Order', order.id, `#${order.orderNumber}`);
    return this.getOrder(tenantId, order.id);
  }

  /** Kitchen display queue: pending tickets first (oldest first), then recently served ones. */
  async listKitchenOrders(tenantId: string) {
    const [pending, ready] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where: {
          tenantId,
          kitchenStatus: KitchenStatus.PENDING,
          status: { not: OrderStatus.CANCELED },
        },
        orderBy: { kitchenUpdatedAt: 'asc' },
        include: { items: true },
      }),
      this.prisma.order.findMany({
        where: {
          tenantId,
          kitchenStatus: KitchenStatus.READY,
          status: { not: OrderStatus.CANCELED },
          kitchenUpdatedAt: { gte: new Date(Date.now() - 2 * 60 * 60 * 1000) },
        },
        orderBy: { kitchenUpdatedAt: 'desc' },
        take: 20,
        include: { items: true },
      }),
    ]);

    const mapTicket = (o: (typeof pending)[number]) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      tableNumber: o.tableNumber,
      status: o.status,
      kitchenStatus: o.kitchenStatus,
      note: o.note,
      itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
      createdAt: o.createdAt,
      kitchenUpdatedAt: o.kitchenUpdatedAt,
      items: o.items.map((i) => ({
        productName: i.productName,
        optionsText: i.optionsText ?? null,
        quantity: i.quantity,
      })),
    });

    return { pending: pending.map(mapTicket), ready: ready.map(mapTicket) };
  }

  /** Kitchen staff served the ticket. */
  async markKitchenReady(tenantId: string, userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      select: { id: true, orderNumber: true, status: true, kitchenStatus: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status === OrderStatus.CANCELED) {
      throw new BadRequestException('Canceled orders cannot be marked ready');
    }

    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: { kitchenStatus: KitchenStatus.READY, kitchenUpdatedAt: new Date() },
    });

    await this.audit(
      tenantId,
      userId,
      'KITCHEN_READY',
      'Order',
      order.id,
      `#${order.orderNumber} — ticket served`,
    );
    return { id: updated.id, kitchenStatus: updated.kitchenStatus };
  }

  async listOrders(
    tenantId: string,
    from?: string,
    to?: string,
    page?: number,
  ) {
    const where: Prisma.OrderWhereInput = { tenantId };
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to) } : {}),
      };
    }

    const currentPage = Math.max(1, page ?? 1);
    const [orders, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (currentPage - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: {
          createdBy: { select: { fullName: true } },
          _count: { select: { items: true } },
          payment: { select: { id: true } },
        },
      }),
      this.prisma.order.count({ where }),
    ]);

    return {
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        tableNumber: o.tableNumber,
        status: o.status,
        total: Number(o.total),
        itemCount: o._count.items,
        cashierName: o.createdBy?.fullName ?? null,
        paid: Boolean(o.payment),
        createdAt: o.createdAt,
      })),
      total,
      page: currentPage,
      pageSize: PAGE_SIZE,
    };
  }

  async getOrder(tenantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: {
        items: true,
        payment: true,
        createdBy: { select: { fullName: true } },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return this.mapOrder(order);
  }

  /** Refunds a completed order and restores the ingredients it consumed. */
  async refundOrder(tenantId: string, userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: { items: { include: { product: { include: { recipeItems: true } } } } },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== OrderStatus.COMPLETED) {
      throw new BadRequestException('Only completed orders can be refunded');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.REFUNDED },
      });

      for (const item of order.items) {
        if (!item.product) continue;
        for (const recipeItem of item.product.recipeItems) {
          const restore = Number(recipeItem.quantityPerUnit) * item.quantity;
          await tx.inventoryItem.update({
            where: { id: recipeItem.inventoryItemId },
            data: { quantity: { increment: restore } },
          });
          await tx.stockMovement.create({
            data: {
              tenantId,
              inventoryItemId: recipeItem.inventoryItemId,
              type: StockMovementType.REFUND,
              quantity: restore,
              orderId: order.id,
              createdById: userId,
            },
          });
        }
      }
    });

    await this.audit(tenantId, userId, 'ORDER_REFUNDED', 'Order', order.id, `#${order.orderNumber}`);
    return this.getOrder(tenantId, order.id);
  }

  /**
   * Validates items, merges identical lines, computes totals. Each item is either a
   * menu product (productId) or a custom one-off item (customName + customPrice).
   */
  private async prepareLines(tenantId: string, items: OrderItemInputDto[], discountInput?: number) {
    type MergedLine = {
      productId: string | null;
      optionIds: string[];
      quantity: number;
      customName?: string;
      customPrice?: number;
    };
    const merged = new Map<string, MergedLine>();
    for (const item of items) {
      const optionIds = [...new Set(item.optionIds ?? [])].sort();
      const hasProduct = Boolean(item.productId);
      const isCustom = item.customName !== undefined || item.customPrice !== undefined;

      if (hasProduct && isCustom) {
        throw new BadRequestException('An item cannot be both a menu product and a custom item');
      }
      if (!hasProduct && !isCustom) {
        throw new BadRequestException('Each item needs a productId or a custom name and price');
      }

      if (hasProduct) {
        const key = `p|${item.productId}|${optionIds.join(',')}`;
        const existing = merged.get(key);
        if (existing) {
          existing.quantity += item.quantity;
        } else {
          merged.set(key, { productId: item.productId!, optionIds, quantity: item.quantity });
        }
        continue;
      }

      const name = (item.customName ?? '').trim();
      const price = Math.round((item.customPrice ?? 0) * 100) / 100;
      if (!name) {
        throw new BadRequestException('Custom items need a name');
      }
      if (item.customPrice === undefined || item.customPrice === null || item.customPrice < 0) {
        throw new BadRequestException('Custom items need a price of 0 or more');
      }
      if (optionIds.length > 0) {
        throw new BadRequestException('Custom items cannot have product options');
      }
      const key = `c|${name}|${price}`;
      const existing = merged.get(key);
      if (existing) {
        existing.quantity += item.quantity;
      } else {
        merged.set(key, { productId: null, optionIds, quantity: item.quantity, customName: name, customPrice: price });
      }
    }

    const productIds = [...new Set([...merged.values()].filter((m) => m.productId).map((m) => m.productId!))];
    const products = await this.prisma.product.findMany({
      where: { tenantId, id: { in: productIds }, isActive: true },
      include: {
        recipeItems: true,
        optionGroups: { orderBy: { sortOrder: 'asc' }, include: { options: { orderBy: { sortOrder: 'asc' } } } },
      },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    for (const m of merged.values()) {
      if (m.productId && !productMap.has(m.productId)) {
        throw new BadRequestException('Order contains an unavailable product');
      }
    }

    const lines: PreparedLine[] = [...merged.values()].map((m) => {
      if (!m.productId) {
        const unitPrice = Math.round((m.customPrice ?? 0) * 100) / 100;
        const lineTotal = Math.round(unitPrice * m.quantity * 100) / 100;
        return {
          productId: null,
          productName: m.customName!,
          unitPrice,
          quantity: m.quantity,
          lineTotal,
          optionsText: null as string | null,
        };
      }
      const product = productMap.get(m.productId)!;
      const { unitPrice, optionsText } = this.resolveOptions(product, m.optionIds);
      const lineTotal = Math.round(unitPrice * m.quantity * 100) / 100;
      return {
        productId: product.id,
        productName: product.name,
        unitPrice,
        quantity: m.quantity,
        lineTotal,
        optionsText,
      };
    });

    const subtotal = Math.round(lines.reduce((sum, l) => sum + l.lineTotal, 0) * 100) / 100;
    const discount = Math.round((discountInput ?? 0) * 100) / 100;
    if (discount > subtotal) {
      throw new BadRequestException('Discount cannot be larger than the order total');
    }
    const total = Math.round((subtotal - discount) * 100) / 100;

    return { products: productMap, lines, subtotal, discount, total };
  }

  /** Resolves option ids against a product: validates them, sums price deltas, builds the options text. */
  private resolveOptions(product: ProductWithRecipe, optionIds: string[]) {
    if (optionIds.length === 0) {
      return { unitPrice: Number(product.price), optionsText: null as string | null };
    }

    const selectedSet = new Set(optionIds);
    let delta = 0;
    const names: string[] = [];
    for (const group of product.optionGroups) {
      let groupCount = 0;
      for (const option of group.options) {
        if (selectedSet.delete(option.id)) {
          delta += Number(option.priceDelta);
          names.push(option.name);
          groupCount++;
        }
      }
      if (groupCount > group.maxSelect) {
        throw new BadRequestException(`Option group "${group.name}" allows at most ${group.maxSelect} selection(s)`);
      }
    }
    if (selectedSet.size > 0) {
      throw new BadRequestException('Order contains an unknown product option');
    }

    const unitPrice = Math.round((Number(product.price) + delta) * 100) / 100;
    return { unitPrice, optionsText: names.join(', ') };
  }

  /** Deducts ingredient stock per recipe and records SALE movements (tx-scoped). */
  private async deductStock(
    tx: Prisma.TransactionClient,
    tenantId: string,
    userId: string,
    orderId: string,
    lines: PreparedLine[],
    products: Map<string, ProductWithRecipe>,
  ) {
    for (const line of lines) {
      // Custom (one-off) items have no recipe — nothing to deduct.
      if (!line.productId) continue;
      const product = products.get(line.productId)!;
      for (const recipeItem of product.recipeItems) {
        const deduction = Number(recipeItem.quantityPerUnit) * line.quantity;
        await tx.inventoryItem.update({
          where: { id: recipeItem.inventoryItemId },
          data: { quantity: { decrement: deduction } },
        });
        await tx.stockMovement.create({
          data: {
            tenantId,
            inventoryItemId: recipeItem.inventoryItemId,
            type: StockMovementType.SALE,
            quantity: -deduction,
            orderId,
            createdById: userId,
          },
        });
      }
    }
  }

  /** Validates the cash the customer handed over and computes the change to return. */
  private paymentData(tenantId: string, total: number, cashReceived?: number) {
    if (cashReceived === undefined) {
      return { tenantId, method: PaymentMethod.CASH, amount: total };
    }
    if (cashReceived < total) {
      throw new BadRequestException('Cash received is less than the total');
    }
    const changeGiven = Math.round((cashReceived - total) * 100) / 100;
    return { tenantId, method: PaymentMethod.CASH, amount: total, cashReceived, changeGiven };
  }

  private mapOrder(order: Prisma.OrderGetPayload<{ include: { items: true; payment: true } }> & {
    createdBy?: { fullName: string } | null;
  }) {
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      tableNumber: order.tableNumber,
      status: order.status,
      subtotal: Number(order.subtotal),
      discount: Number(order.discount),
      total: Number(order.total),
      note: order.note,
      customerName: order.customerName,
      createdAt: order.createdAt,
      cashierName: (order as any).createdBy?.fullName ?? null,
      payment: order.payment
        ? {
            method: order.payment.method,
            amount: Number(order.payment.amount),
            cashReceived:
              order.payment.cashReceived !== null ? Number(order.payment.cashReceived) : null,
            changeGiven:
              order.payment.changeGiven !== null ? Number(order.payment.changeGiven) : null,
          }
        : null,
      items: ('items' in order ? order.items : []).map((i: any) => ({
        id: i.id,
        productName: i.productName,
        optionsText: i.optionsText ?? null,
        unitPrice: Number(i.unitPrice),
        quantity: i.quantity,
        lineTotal: Number(i.lineTotal),
      })),
    };
  }

  private async audit(
    tenantId: string,
    userId: string,
    action: string,
    entity: string,
    entityId: string | null,
    details: string | null,
  ) {
    await this.prisma.auditLog.create({
      data: { tenantId, userId, action, entity, entityId, details },
    });
  }
}