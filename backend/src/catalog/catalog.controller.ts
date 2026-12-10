import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CatalogService } from './catalog.service';
import {
  CreateCategoryDto,
  CreateOptionGroupDto,
  CreateProductDto,
  UpdateCategoryDto,
  UpdateProductDto,
  UpdateRecipeDto,
} from './catalog.dto';
import { CurrentUser, JwtPayloadUser, Roles } from '../common/decorators';
import { requireTenantId } from '../common/guards';

@Controller('catalog')
export class CatalogController {
  constructor(private catalogService: CatalogService) {}

  // ---------- Categories ----------

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Get('categories')
  listCategories(@CurrentUser() user: JwtPayloadUser) {
    return this.catalogService.listCategories(requireTenantId(user));
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Post('categories')
  createCategory(
    @CurrentUser() user: JwtPayloadUser,
    @Body() dto: CreateCategoryDto,
  ) {
    return this.catalogService.createCategory(requireTenantId(user), user.sub, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Patch('categories/:id')
  updateCategory(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') categoryId: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.catalogService.updateCategory(requireTenantId(user), user.sub, categoryId, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Delete('categories/:id')
  deleteCategory(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') categoryId: string,
  ) {
    return this.catalogService.deleteCategory(requireTenantId(user), categoryId);
  }

  // ---------- Products ----------

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Get('products')
  listProducts(
    @CurrentUser() user: JwtPayloadUser,
    @Query('includeInactive') includeInactive?: string,
    @Query('categoryId') categoryId?: string,
  ) {
    return this.catalogService.listProducts(
      requireTenantId(user),
      includeInactive === 'true',
      categoryId || undefined,
    );
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Post('products')
  createProduct(
    @CurrentUser() user: JwtPayloadUser,
    @Body() dto: CreateProductDto,
  ) {
    return this.catalogService.createProduct(requireTenantId(user), user.sub, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Patch('products/:id')
  updateProduct(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') productId: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.catalogService.updateProduct(requireTenantId(user), user.sub, productId, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Delete('products/:id')
  deleteProduct(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') productId: string,
  ) {
    return this.catalogService.deleteProduct(requireTenantId(user), user.sub, productId);
  }

  // ---------- Option groups ----------

  @Roles(Role.OWNER, Role.MANAGER)
  @Post('products/:id/option-groups')
  createOptionGroup(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') productId: string,
    @Body() dto: CreateOptionGroupDto,
  ) {
    return this.catalogService.createOptionGroup(requireTenantId(user), user.sub, productId, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Delete('option-groups/:id')
  deleteOptionGroup(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') groupId: string,
  ) {
    return this.catalogService.deleteOptionGroup(requireTenantId(user), user.sub, groupId);
  }

  // ---------- Recipes ----------

  @Roles(Role.OWNER, Role.MANAGER)
  @Post('products/:id/recipe')
  updateRecipe(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') productId: string,
    @Body() dto: UpdateRecipeDto,
  ) {
    return this.catalogService.updateRecipe(requireTenantId(user), user.sub, productId, dto);
  }
}