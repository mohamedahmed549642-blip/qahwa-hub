import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { InventoryService } from './inventory.service';
import {
  CreateInventoryItemDto,
  CreateMovementDto,
  UpdateInventoryItemDto,
} from './inventory.dto';
import { CurrentUser, JwtPayloadUser, Roles } from '../common/decorators';
import { requireTenantId } from '../common/guards';

@Controller('inventory')
export class InventoryController {
  constructor(private inventoryService: InventoryService) {}

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Get()
  listItems(@CurrentUser() user: JwtPayloadUser) {
    return this.inventoryService.listItems(requireTenantId(user));
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Post()
  createItem(
    @CurrentUser() user: JwtPayloadUser,
    @Body() dto: CreateInventoryItemDto,
  ) {
    return this.inventoryService.createItem(requireTenantId(user), user.sub, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Patch(':id')
  updateItem(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') itemId: string,
    @Body() dto: UpdateInventoryItemDto,
  ) {
    return this.inventoryService.updateItem(requireTenantId(user), itemId, dto);
  }

  @Roles(Role.OWNER)
  @Delete(':id')
  deleteItem(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') itemId: string,
  ) {
    return this.inventoryService.deleteItem(requireTenantId(user), itemId);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Post(':id/movements')
  createMovement(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') itemId: string,
    @Body() dto: CreateMovementDto,
  ) {
    return this.inventoryService.createMovement(requireTenantId(user), user.sub, itemId, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Get('movements')
  listMovements(
    @CurrentUser() user: JwtPayloadUser,
    @Query('itemId') itemId?: string,
  ) {
    return this.inventoryService.listMovements(requireTenantId(user), itemId);
  }
}