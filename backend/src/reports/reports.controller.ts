import { Controller, Get } from '@nestjs/common';
import { Role } from '@prisma/client';
import { ReportsService } from './reports.service';
import { CurrentUser, JwtPayloadUser, Roles } from '../common/decorators';
import { requireTenantId } from '../common/guards';

@Controller('reports')
export class ReportsController {
  constructor(private reportsService: ReportsService) {}

  @Roles(Role.OWNER, Role.MANAGER)
  @Get('dashboard')
  getDashboard(@CurrentUser() user: JwtPayloadUser) {
    return this.reportsService.getDashboard(requireTenantId(user));
  }
}