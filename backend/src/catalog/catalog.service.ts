import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateCategoryDto,
  CreateOptionGroupDto,
  CreateProductDto,
  UpdateCategoryDto,
  UpdateProductDto,
  UpdateRecipeDto,
} from './catalog.dto';

@Injectable()
export class CatalogService {
  constructor(private prisma: PrismaService) {}

  // ---------- Categories ----------

  async listCategories(tenantId: string) {
    const categories = await this.prisma.category.findMany({
      where: { tenantId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { products: true } } },
    });
    return categories.map((c) => ({ id: c.id, name: c.name, sortOrder: c.sortOrder, productCount: c._count.products }));
  }

  async createCategory(tenantId: string, userId: string, dto: CreateCategoryDto) {
    const category = await this.prisma.category.create({
      data: { tenantId, name: dto.name, sortOrder: dto.sortOrder ?? 0 },
    });
    await this.audit(tenantId, userId, 'CATEGORY_CREATED', 'Category', category.id, dto.name);
    return { id: category.id, name: category.name, sortOrder: category.sortOrder };
  }

  async updateCategory(tenantId: string, userId: string, categoryId: string, dto: UpdateCategoryDto) {
    if (dto.name === undefined && dto.sortOrder === undefined) {
      throw new BadRequestException('Nothing to update');
    }
    await this.ensureCategory(tenantId, categoryId);
    const category = await this.prisma.category.update({
      where: { id: categoryId },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
      },
    });
    await this.audit(
      tenantId,
      userId,
      'CATEGORY_UPDATED',
      'Category',
      category.id,
      `${category.name} (order ${category.sortOrder})`,
    );
    return { id: category.id, name: category.name, sortOrder: category.sortOrder };
  }

  async deleteCategory(tenantId: string, categoryId: string) {
    await this.ensureCategory(tenantId, categoryId);
    // Detach products first so their history stays intact
    await this.prisma.$transaction([
      this.prisma.product.updateMany({ where: { tenantId, categoryId }, data: { categoryId: null } }),
      this.prisma.category.delete({ where: { id: categoryId } }),
    ]);
    return { deleted: true };
  }

  // ---------- Products ----------

  async listProducts(tenantId: string, includeInactive: boolean, categoryId?: string) {
    const where: Prisma.ProductWhereInput = {
      tenantId,
      ...(categoryId ? { categoryId } : {}),
      ...(includeInactive ? {} : { isActive: true }),
    };
    const products = await this.prisma.product.findMany({
      where,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: {
        category: { select: { id: true, name: true } },
        recipeItems: { include: { inventoryItem: { select: { id: true, name: true, unit: true } } } },
        optionGroups: {
          orderBy: { sortOrder: 'asc' },
          include: { options: { orderBy: { sortOrder: 'asc' } } },
        },
      },
    });
    return products.map((p) => ({
      id: p.id,
      name: p.name,
      price: Number(p.price),
      cost: p.cost !== null ? Number(p.cost) : null,
      imageUrl: p.imageUrl,
      isActive: p.isActive,
      sortOrder: p.sortOrder,
      category: p.category,
      optionGroups: p.optionGroups.map((g) => ({
        id: g.id,
        name: g.name,
        maxSelect: g.maxSelect,
        options: g.options.map((o) => ({ id: o.id, name: o.name, priceDelta: Number(o.priceDelta) })),
      })),
      recipe: p.recipeItems.map((r) => ({
        inventoryItemId: r.inventoryItemId,
        inventoryItemName: r.inventoryItem.name,
        unit: r.inventoryItem.unit,
        quantityPerUnit: Number(r.quantityPerUnit),
      })),
    }));
  }

  async createProduct(tenantId: string, userId: string, dto: CreateProductDto) {
    if (dto.categoryId) await this.ensureCategory(tenantId, dto.categoryId);
    const product = await this.prisma.product.create({
      data: {
        tenantId,
        name: dto.name,
        price: dto.price,
        cost: dto.cost ?? null,
        categoryId: dto.categoryId ?? null,
        imageUrl: dto.imageUrl ?? null,
        sortOrder: dto.sortOrder ?? 0,
      },
    });
    await this.audit(tenantId, userId, 'PRODUCT_CREATED', 'Product', product.id, dto.name);
    return { id: product.id, name: product.name, price: Number(product.price) };
  }

  async updateProduct(tenantId: string, userId: string, productId: string, dto: UpdateProductDto) {
    await this.ensureProduct(tenantId, productId);
    if (dto.categoryId) await this.ensureCategory(tenantId, dto.categoryId);
    const product = await this.prisma.product.update({
      where: { id: productId },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.price !== undefined && { price: dto.price }),
        ...(dto.cost !== undefined && { cost: dto.cost }),
        ...(dto.categoryId !== undefined && { categoryId: dto.categoryId }),
        ...(dto.imageUrl !== undefined && { imageUrl: dto.imageUrl }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
      },
    });
    await this.audit(tenantId, userId, 'PRODUCT_UPDATED', 'Product', product.id, product.name);
    return { id: product.id, name: product.name, price: Number(product.price) };
  }

  /** Deletes a product; if it appears in past orders it is deactivated instead. */
  async deleteProduct(tenantId: string, userId: string, productId: string) {
    const product = await this.ensureProduct(tenantId, productId);
    const orderItemCount = await this.prisma.orderItem.count({ where: { productId } });
    if (orderItemCount > 0) {
      await this.prisma.product.update({ where: { id: productId }, data: { isActive: false } });
      await this.audit(tenantId, userId, 'PRODUCT_DEACTIVATED', 'Product', productId, product.name);
      return { deleted: false, deactivated: true };
    }
    await this.prisma.$transaction([
      this.prisma.recipe.deleteMany({ where: { productId } }),
      this.prisma.product.delete({ where: { id: productId } }),
    ]);
    await this.audit(tenantId, userId, 'PRODUCT_DELETED', 'Product', productId, product.name);
    return { deleted: true, deactivated: false };
  }

  // ---------- Option groups ----------

  /** Creates an option group on a product (e.g. Milk: Full/Half/None, or multi add-ons). */
  async createOptionGroup(tenantId: string, userId: string, productId: string, dto: CreateOptionGroupDto) {
    const product = await this.ensureProduct(tenantId, productId);
    if (!dto.options || dto.options.length === 0) {
      throw new BadRequestException('An option group needs at least one option');
    }

    const group = await this.prisma.productOptionGroup.create({
      data: {
        productId,
        name: dto.name,
        maxSelect: dto.maxSelect ?? 1,
        options: {
          create: dto.options.map((o, i) => ({
            name: o.name,
            priceDelta: o.priceDelta ?? 0,
            sortOrder: i,
          })),
        },
      },
      include: { options: { orderBy: { sortOrder: 'asc' } } },
    });

    await this.audit(tenantId, userId, 'OPTION_GROUP_CREATED', 'Product', productId, `${product.name}: ${dto.name}`);
    return {
      id: group.id,
      name: group.name,
      maxSelect: group.maxSelect,
      options: group.options.map((o) => ({ id: o.id, name: o.name, priceDelta: Number(o.priceDelta) })),
    };
  }

  async deleteOptionGroup(tenantId: string, userId: string, groupId: string) {
    const group = await this.prisma.productOptionGroup.findFirst({
      where: { id: groupId, product: { tenantId } },
    });
    if (!group) throw new NotFoundException('Option group not found');
    await this.prisma.productOptionGroup.delete({ where: { id: groupId } });
    await this.audit(tenantId, userId, 'OPTION_GROUP_DELETED', 'Product', group.productId, group.name);
    return { deleted: true };
  }

  // ---------- Recipes ----------

  /** Replaces the recipe (ingredient quantities per unit sold) for a product. */
  async updateRecipe(tenantId: string, userId: string, productId: string, dto: UpdateRecipeDto) {
    await this.ensureProduct(tenantId, productId);

    const inventoryIds = dto.items.map((i) => i.inventoryItemId);
    const inventoryCount = await this.prisma.inventoryItem.count({
      where: { tenantId, id: { in: inventoryIds } },
    });
    if (inventoryCount !== new Set(inventoryIds).size) {
      throw new BadRequestException('Recipe contains an unknown inventory item');
    }

    await this.prisma.$transaction([
      this.prisma.recipe.deleteMany({ where: { productId } }),
      this.prisma.recipe.createMany({
        data: dto.items.map((i) => ({
          productId,
          inventoryItemId: i.inventoryItemId,
          quantityPerUnit: i.quantityPerUnit,
        })),
      }),
    ]);
    await this.audit(tenantId, userId, 'RECIPE_UPDATED', 'Product', productId, `${dto.items.length} items`);
    return { productId, itemCount: dto.items.length };
  }

  // ---------- Helpers ----------

  private async ensureCategory(tenantId: string, categoryId: string) {
    const category = await this.prisma.category.findFirst({ where: { id: categoryId, tenantId } });
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  private async ensureProduct(tenantId: string, productId: string) {
    const product = await this.prisma.product.findFirst({ where: { id: productId, tenantId } });
    if (!product) throw new NotFoundException('Product not found');
    return product;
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