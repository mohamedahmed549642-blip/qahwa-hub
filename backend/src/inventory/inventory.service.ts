import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { StockMovementType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateInventoryItemDto,
  CreateMovementDto,
  UpdateInventoryItemDto,
} from './inventory.dto';

@Injectable()
export class InventoryService {
  constructor(private prisma: PrismaService) {}

  async listItems(tenantId: string) {
    const items = await this.prisma.inventoryItem.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
      include: { _count: { select: { recipeUsages: true } } },
    });
    return items.map((item) => ({
      id: item.id,
      name: item.name,
      unit: item.unit,
      quantity: Number(item.quantity),
      lowStockThreshold: Number(item.lowStockThreshold),
      isLowStock: Number(item.quantity) <= Number(item.lowStockThreshold),
      usedInRecipes: item._count.recipeUsages,
    }));
  }

  async createItem(tenantId: string, userId: string, dto: CreateInventoryItemDto) {
    const item = await this.prisma.inventoryItem.create({
      data: {
        tenantId,
        name: dto.name,
        unit: dto.unit,
        quantity: dto.quantity ?? 0,
        lowStockThreshold: dto.lowStockThreshold ?? 0,
      },
    });
    if ((dto.quantity ?? 0) > 0) {
      await this.prisma.stockMovement.create({
        data: {
          tenantId,
          inventoryItemId: item.id,
          type: StockMovementType.PURCHASE,
          quantity: dto.quantity,
          note: 'Initial stock',
          createdById: userId,
        },
      });
    }
    await this.audit(tenantId, userId, 'INVENTORY_ITEM_CREATED', 'InventoryItem', item.id, dto.name);
    return { id: item.id, name: item.name, unit: item.unit };
  }

  async updateItem(tenantId: string, itemId: string, dto: UpdateInventoryItemDto) {
    await this.ensureItem(tenantId, itemId);
    const item = await this.prisma.inventoryItem.update({
      where: { id: itemId },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.unit !== undefined && { unit: dto.unit }),
        ...(dto.lowStockThreshold !== undefined && { lowStockThreshold: dto.lowStockThreshold }),
      },
    });
    return { id: item.id, name: item.name, unit: item.unit };
  }

  async deleteItem(tenantId: string, itemId: string) {
    await this.ensureItem(tenantId, itemId);
    await this.prisma.inventoryItem.delete({ where: { id: itemId } });
    return { deleted: true };
  }

  /**
   * Records a stock movement and updates the quantity.
   * PURCHASE: positive quantity adds stock. WASTE: positive quantity removes stock.
   * ADJUSTMENT: signed quantity applied directly (e.g. -2 after recount).
   */
  async createMovement(tenantId: string, userId: string, itemId: string, dto: CreateMovementDto) {
    const item = await this.ensureItem(tenantId, itemId);
    if (dto.quantity === 0) {
      throw new BadRequestException('Quantity cannot be zero');
    }

    let delta = dto.quantity;
    if (dto.type === StockMovementType.WASTE) {
      if (dto.quantity < 0) throw new BadRequestException('Waste quantity must be positive');
      delta = -dto.quantity;
    }
    if (dto.type === StockMovementType.PURCHASE && dto.quantity < 0) {
      throw new BadRequestException('Purchase quantity must be positive');
    }

    const movement = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.inventoryItem.update({
        where: { id: itemId },
        data: { quantity: { increment: delta } },
      });
      return tx.stockMovement.create({
        data: {
          tenantId,
          inventoryItemId: itemId,
          type: dto.type,
          quantity: delta,
          note: dto.note,
          createdById: userId,
        },
        include: { inventoryItem: { select: { name: true, unit: true } } },
      }).then((m) => ({ m, updated }));
    });

    await this.audit(tenantId, userId, 'STOCK_MOVEMENT', 'InventoryItem', itemId, `${dto.type} ${delta} ${item.unit}`);
    return {
      id: movement.m.id,
      type: movement.m.type,
      quantity: Number(movement.m.quantity),
      note: movement.m.note,
      createdAt: movement.m.createdAt,
      itemName: movement.m.inventoryItem.name,
      newQuantity: Number(movement.updated.quantity),
    };
  }

  async listMovements(tenantId: string, itemId?: string) {
    const movements = await this.prisma.stockMovement.findMany({
      where: { tenantId, ...(itemId ? { inventoryItemId: itemId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        inventoryItem: { select: { name: true, unit: true } },
        createdBy: { select: { fullName: true } },
      },
    });
    return movements.map((m) => ({
      id: m.id,
      type: m.type,
      quantity: Number(m.quantity),
      note: m.note,
      createdAt: m.createdAt,
      itemName: m.inventoryItem.name,
      unit: m.inventoryItem.unit,
      byName: m.createdBy?.fullName ?? null,
    }));
  }

  private async ensureItem(tenantId: string, itemId: string) {
    const item = await this.prisma.inventoryItem.findFirst({ where: { id: itemId, tenantId } });
    if (!item) throw new NotFoundException('Inventory item not found');
    return item;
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