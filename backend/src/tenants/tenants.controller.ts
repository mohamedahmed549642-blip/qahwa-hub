import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { Role } from '@prisma/client';
import { TenantsService } from './tenants.service';
import {
  AddEmployeeDto,
  ChangePlanDto,
  UpdateEmployeeRoleDto,
  UpdateTenantDto,
} from './tenants.dto';
import { CurrentUser, JwtPayloadUser, Roles } from '../common/decorators';
import { requireTenantId } from '../common/guards';

@Controller('tenants')
export class TenantsController {
  constructor(private tenantsService: TenantsService) {}

  @Get('me')
  getMyTenant(@CurrentUser() user: JwtPayloadUser) {
    return this.tenantsService.getMyTenant(requireTenantId(user));
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Patch('me')
  updateMyTenant(
    @CurrentUser() user: JwtPayloadUser,
    @Body() dto: UpdateTenantDto,
  ) {
    return this.tenantsService.updateMyTenant(requireTenantId(user), user.sub, dto);
  }

  @Roles(Role.OWNER)
  @Get('me/subscription')
  getSubscription(@CurrentUser() user: JwtPayloadUser) {
    return this.tenantsService.getSubscription(requireTenantId(user));
  }

  @Roles(Role.OWNER)
  @Post('me/subscription')
  changePlan(
    @CurrentUser() user: JwtPayloadUser,
    @Body() dto: ChangePlanDto,
  ) {
    return this.tenantsService.changePlan(requireTenantId(user), user.sub, dto);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Get('me/employees')
  listEmployees(@CurrentUser() user: JwtPayloadUser) {
    return this.tenantsService.listEmployees(requireTenantId(user));
  }

  @Roles(Role.OWNER)
  @Post('me/employees')
  addEmployee(
    @CurrentUser() user: JwtPayloadUser,
    @Body() dto: AddEmployeeDto,
  ) {
    return this.tenantsService.addEmployee(requireTenantId(user), user.sub, dto);
  }

  @Roles(Role.OWNER)
  @Patch('me/employees/:userId')
  updateEmployeeRole(
    @CurrentUser() user: JwtPayloadUser,
    @Param('userId') targetUserId: string,
    @Body() dto: UpdateEmployeeRoleDto,
  ) {
    return this.tenantsService.updateEmployeeRole(requireTenantId(user), user.sub, targetUserId, dto);
  }

  @Roles(Role.OWNER)
  @Delete('me/employees/:userId')
  removeEmployee(
    @CurrentUser() user: JwtPayloadUser,
    @Param('userId') targetUserId: string,
  ) {
    return this.tenantsService.removeEmployee(requireTenantId(user), user.sub, targetUserId);
  }
}