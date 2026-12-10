import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { Role } from '@prisma/client';
import { ExpensesService } from './expenses.service';
import { CreateExpenseDto, EXPENSE_CATEGORIES } from './expenses.dto';
import { CurrentUser, JwtPayloadUser, Roles } from '../common/decorators';
import { requireTenantId } from '../common/guards';

@Controller('expenses')
export class ExpensesController {
  constructor(private expensesService: ExpensesService) {}

  @Roles(Role.OWNER, Role.MANAGER)
  @Get()
  listExpenses(
    @CurrentUser() user: JwtPayloadUser,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.expensesService.listExpenses(requireTenantId(user), from, to);
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Get('categories')
  listCategories() {
    return { categories: EXPENSE_CATEGORIES };
  }

  @Roles(Role.OWNER, Role.MANAGER)
  @Post()
  createExpense(
    @CurrentUser() user: JwtPayloadUser,
    @Body() dto: CreateExpenseDto,
  ) {
    return this.expensesService.createExpense(requireTenantId(user), user.sub, dto);
  }

  @Roles(Role.OWNER)
  @Delete(':id')
  deleteExpense(
    @CurrentUser() user: JwtPayloadUser,
    @Param('id') expenseId: string,
  ) {
    return this.expensesService.deleteExpense(requireTenantId(user), user.sub, expenseId);
  }
}