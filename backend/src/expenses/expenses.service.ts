import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateExpenseDto } from './expenses.dto';

@Injectable()
export class ExpensesService {
  constructor(private prisma: PrismaService) {}

  async listExpenses(tenantId: string, from?: string, to?: string) {
    const where: Prisma.ExpenseWhereInput = { tenantId };
    if (from || to) {
      where.expenseDate = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to) } : {}),
      };
    }
    const expenses = await this.prisma.expense.findMany({
      where,
      orderBy: { expenseDate: 'desc' },
      take: 200,
      include: { createdBy: { select: { fullName: true } } },
    });
    const totalAmount = expenses.reduce((sum, e) => sum + Number(e.amount), 0);
    return {
      expenses: expenses.map((e) => ({
        id: e.id,
        category: e.category,
        description: e.description,
        amount: Number(e.amount),
        expenseDate: e.expenseDate,
        createdByName: e.createdBy?.fullName ?? null,
      })),
      totalAmount: Math.round(totalAmount * 100) / 100,
    };
  }

  async createExpense(tenantId: string, userId: string, dto: CreateExpenseDto) {
    const expense = await this.prisma.expense.create({
      data: {
        tenantId,
        category: dto.category,
        description: dto.description,
        amount: dto.amount,
        expenseDate: dto.expenseDate ? new Date(dto.expenseDate) : new Date(),
        createdById: userId,
      },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId,
        action: 'EXPENSE_CREATED',
        entity: 'Expense',
        entityId: expense.id,
        details: `${dto.category} — ${dto.amount}`,
      },
    });
    return {
      id: expense.id,
      category: expense.category,
      description: expense.description,
      amount: Number(expense.amount),
      expenseDate: expense.expenseDate,
    };
  }

  async deleteExpense(tenantId: string, userId: string, expenseId: string) {
    const expense = await this.prisma.expense.findFirst({
      where: { id: expenseId, tenantId },
    });
    if (!expense) throw new NotFoundException('Expense not found');
    await this.prisma.expense.delete({ where: { id: expenseId } });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId,
        action: 'EXPENSE_DELETED',
        entity: 'Expense',
        entityId: expenseId,
        details: `${expense.category} — ${Number(expense.amount)}`,
      },
    });
    return { deleted: true };
  }
}