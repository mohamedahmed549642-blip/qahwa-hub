import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { OrdersService } from './orders.service';
import { AddItemsDto, CreateOrderDto, PayOrderDto, SettleOrderDto } from './orders.dto';
import { CurrentUser, JwtPayloadUser, Roles } from '../common/decorators';
import { requireTenantId } from '../common/guards';

@Controller('orders')
export class OrdersController {
  constructor(private ordersService: OrdersService) {}

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Post()
  createOrder(
    @CurrentUser() user: JwtPayloadUser,
    @Body() dto: CreateOrderDto,
  ) {
    return this.ordersService.createOrder(requireTenantId(user), user.sub, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Get()
  listOrders(
    @CurrentUser() user: JwtPayloadUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
  ) {
    const pageNumber = page ? Number(page) : undefined;
    return this.ordersService.listOrders(
      requireTenantId(user),
      from,
      to,
      Number.isFinite(pageNumber) ? pageNumber : undefined,
    );
  }

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Get('open-tables')
  listOpenTables(@CurrentUser() user: JwtPayloadUser) {
    return this.ordersService.listOpenTables(requireTenantId(user));
  }

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER, Role.KITCHEN)
  @Get('kitchen')
  listKitchenOrders(@CurrentUser() user: JwtPayloadUser) {
    return this.ordersService.listKitchenOrders(requireTenantId(user));
  }

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Get('unpaid')
  listUnpaidOrders(@CurrentUser() user: JwtPayloadUser) {
    return this.ordersService.listUnpaidOrders(requireTenantId(user));
  }

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Get(':id')
  getOrder(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') orderId: string,
  ) {
    return this.ordersService.getOrder(requireTenantId(user), orderId);
  }

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Post(':id/items')
  addItems(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') orderId: string,
    @Body() dto: AddItemsDto,
  ) {
    return this.ordersService.addItems(requireTenantId(user), user.sub, orderId, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER, Role.KITCHEN)
  @Post(':id/ready')
  markKitchenReady(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') orderId: string,
  ) {
    return this.ordersService.markKitchenReady(requireTenantId(user), user.sub, orderId);
  }

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Post(':id/settle')
  settleOrder(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') orderId: string,
    @Body() dto: SettleOrderDto,
  ) {
    return this.ordersService.settleOrder(requireTenantId(user), user.sub, orderId, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Post(':id/pay')
  payOrder(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') orderId: string,
    @Body() dto: PayOrderDto,
  ) {
    return this.ordersService.payOrder(requireTenantId(user), user.sub, orderId, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER, Role.CASHIER)
  @Post(':id/cancel')
  cancelOrder(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') orderId: string,
  ) {
    return this.ordersService.cancelOrder(requireTenantId(user), user.sub, orderId);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Post(':id/refund')
  refundOrder(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') orderId: string,
  ) {
    return this.ordersService.refundOrder(requireTenantId(user), user.sub, orderId);
  }
}