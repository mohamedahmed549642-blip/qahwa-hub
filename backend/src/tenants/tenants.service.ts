import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role, SubscriptionStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AddEmployeeDto, ChangePlanDto, UpdateEmployeeRoleDto, UpdateTenantDto } from './tenants.dto';

@Injectable()
export class TenantsService {
  constructor(private prisma: PrismaService) {}

  /** Business profile for the active tenant. */
  async getMyTenant(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { plan: true },
    });
    if (!tenant) throw new NotFoundException('Business not found');
    return {
      id: tenant.id,
      businessName: tenant.businessName,
      currency: tenant.currency,
      phone: tenant.phone,
      address: tenant.address,
      receiptFooter: tenant.receiptFooter,
      subscriptionStatus: tenant.subscriptionStatus,
      trialEndsAt: tenant.trialEndsAt,
      renewalDate: tenant.renewalDate,
      plan: tenant.plan
        ? { id: tenant.plan.id, code: tenant.plan.code, name: tenant.plan.name, price: Number(tenant.plan.price), maxEmployees: tenant.plan.maxEmployees }
        : null,
    };
  }

  async updateMyTenant(tenantId: string, userId: string, dto: UpdateTenantDto) {
    const tenant = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...(dto.businessName !== undefined && { businessName: dto.businessName }),
        ...(dto.currency !== undefined && { currency: dto.currency }),
        ...(dto.phone !== undefined && { phone: dto.phone }),
        ...(dto.address !== undefined && { address: dto.address }),
        ...(dto.receiptFooter !== undefined && { receiptFooter: dto.receiptFooter }),
      },
    });
    await this.audit(tenantId, userId, 'TENANT_UPDATED', 'Tenant', tenant.id, null);
    return { id: tenant.id, businessName: tenant.businessName };
  }

  /** Subscription details + all available plans. */
  async getSubscription(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { plan: true },
    });
    if (!tenant) throw new NotFoundException('Business not found');
    const plans = await this.prisma.plan.findMany({ orderBy: { price: 'asc' } });
    return {
      status: tenant.subscriptionStatus,
      trialEndsAt: tenant.trialEndsAt,
      renewalDate: tenant.renewalDate,
      currentPlan: tenant.plan
        ? { id: tenant.plan.id, code: tenant.plan.code, name: tenant.plan.name, price: Number(tenant.plan.price), maxEmployees: tenant.plan.maxEmployees, features: tenant.plan.features }
        : null,
      plans: plans.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        price: Number(p.price),
        maxEmployees: p.maxEmployees,
        features: p.features,
      })),
    };
  }

  async changePlan(tenantId: string, userId: string, dto: ChangePlanDto) {
    const plan = await this.prisma.plan.findUnique({ where: { id: dto.planId } });
    if (!plan) throw new NotFoundException('Plan not found');

    const memberCount = await this.prisma.userTenant.count({ where: { tenantId } });
    if (memberCount > plan.maxEmployees) {
      throw new BadRequestException(
        `Your team has ${memberCount} members but this plan allows ${plan.maxEmployees}. Remove members first.`,
      );
    }

    const tenant = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        planId: plan.id,
        subscriptionStatus: SubscriptionStatus.ACTIVE,
        renewalDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });
    await this.audit(tenantId, userId, 'PLAN_CHANGED', 'Plan', plan.id, plan.code);
    return { planId: tenant.planId, status: tenant.subscriptionStatus, renewalDate: tenant.renewalDate };
  }

  async listEmployees(tenantId: string) {
    const memberships = await this.prisma.userTenant.findMany({
      where: { tenantId },
      include: { user: true },
      orderBy: { createdAt: 'asc' },
    });
    return memberships.map((m) => ({
      userId: m.userId,
      email: m.user.email,
      fullName: m.user.fullName,
      role: m.role,
      joinedAt: m.createdAt,
    }));
  }

  async addEmployee(tenantId: string, userId: string, dto: AddEmployeeDto) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, include: { plan: true } });
    if (!tenant) throw new NotFoundException('Business not found');

    const maxEmployees = tenant.plan?.maxEmployees ?? 5;
    const memberCount = await this.prisma.userTenant.count({ where: { tenantId } });
    if (memberCount >= maxEmployees) {
      throw new ForbiddenException(
        `Your plan allows ${maxEmployees} employee accounts. Upgrade your plan to add more.`,
      );
    }

    const existingUser = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existingUser) {
      const alreadyMember = await this.prisma.userTenant.findUnique({
        where: { userId_tenantId: { userId: existingUser.id, tenantId } },
      });
      if (alreadyMember) throw new BadRequestException('This person is already a member of your business');
      await this.prisma.userTenant.create({
        data: { userId: existingUser.id, tenantId, role: dto.role },
      });
      await this.audit(tenantId, userId, 'EMPLOYEE_ADDED', 'User', existingUser.id, existingUser.email);
      return { userId: existingUser.id, email: existingUser.email, fullName: existingUser.fullName, role: dto.role };
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const newUser = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        fullName: dto.fullName,
        memberships: { create: { tenantId, role: dto.role } },
      },
    });
    await this.audit(tenantId, userId, 'EMPLOYEE_ADDED', 'User', newUser.id, newUser.email);
    return { userId: newUser.id, email: newUser.email, fullName: newUser.fullName, role: dto.role };
  }

  async updateEmployeeRole(tenantId: string, userId: string, targetUserId: string, dto: UpdateEmployeeRoleDto) {
    const membership = await this.prisma.userTenant.findUnique({
      where: { userId_tenantId: { userId: targetUserId, tenantId } },
    });
    if (!membership) throw new NotFoundException('This person is not a member of your business');

    await this.prisma.$transaction(async (tx) => {
      if (membership.role === Role.OWNER && dto.role !== Role.OWNER) {
        const owners = await tx.userTenant.count({ where: { tenantId, role: Role.OWNER } });
        if (owners <= 1) {
          throw new BadRequestException('A business must keep at least one owner');
        }
      }
      await tx.userTenant.update({
        where: { userId_tenantId: { userId: targetUserId, tenantId } },
        data: { role: dto.role },
      });
    });
    await this.audit(tenantId, userId, 'EMPLOYEE_ROLE_CHANGED', 'User', targetUserId, dto.role);
    return { userId: targetUserId, role: dto.role };
  }

  async removeEmployee(tenantId: string, userId: string, targetUserId: string) {
    if (targetUserId === userId) {
      throw new BadRequestException('You cannot remove yourself');
    }
    const membership = await this.prisma.userTenant.findUnique({
      where: { userId_tenantId: { userId: targetUserId, tenantId } },
      include: { user: true },
    });
    if (!membership) throw new NotFoundException('This person is not a member of your business');

    if (membership.role === Role.OWNER) {
      const owners = await this.prisma.userTenant.count({ where: { tenantId, role: Role.OWNER } });
      if (owners <= 1) {
        throw new BadRequestException('A business must keep at least one owner');
      }
    }

    await this.prisma.userTenant.delete({
      where: { userId_tenantId: { userId: targetUserId, tenantId } },
    });
    await this.audit(tenantId, userId, 'EMPLOYEE_REMOVED', 'User', targetUserId, membership.user.email);
    return { removed: true };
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