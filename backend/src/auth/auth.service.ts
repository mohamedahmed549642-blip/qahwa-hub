import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Role, SubscriptionStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto, RefreshDto, RegisterDto } from './auth.dto';
import { JwtPayloadUser } from '../common/decorators';

const TRIAL_DAYS = 14;

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private config: ConfigService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const professionalPlan = await this.prisma.plan.findUnique({
      where: { code: 'PROFESSIONAL' },
    });

    // One transaction: user + tenant + OWNER membership + main branch + trial subscription
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        fullName: dto.fullName,
        memberships: {
          create: {
            role: Role.OWNER,
            tenant: {
              create: {
                businessName: dto.businessName,
                subscriptionStatus: SubscriptionStatus.TRIAL,
                trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000),
                planId: professionalPlan?.id,
                branches: { create: { name: 'Main Branch', isMain: true } },
              },
            },
          },
        },
      },
      include: { memberships: { include: { tenant: true } } },
    });

    const membership = user.memberships[0];
    return this.buildAuthResponse(user.id, user.email, user.fullName, membership.tenantId, membership.role, false, membership.tenant.businessName);
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { memberships: { include: { tenant: true }, orderBy: { createdAt: 'asc' } } },
    });
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const membership = user.memberships[0] ?? null;
    return this.buildAuthResponse(
      user.id,
      user.email,
      user.fullName,
      membership?.tenantId ?? null,
      membership?.role ?? null,
      user.isPlatformAdmin,
      membership?.tenant.businessName ?? null,
    );
  }

  async refresh(dto: RefreshDto) {
    let payload: JwtPayloadUser;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayloadUser>(
        dto.refreshToken,
        { secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET') },
      );
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { memberships: { orderBy: { createdAt: 'asc' } } },
    });
    if (!user) {
      throw new UnauthorizedException('Account no longer exists');
    }

    // Re-resolve the active membership from the DB (handles removal from a tenant)
    const membership =
      user.memberships.find((m) => m.tenantId === payload.activeTenantId) ??
      user.memberships[0] ??
      null;

    return this.buildAuthResponse(
      user.id,
      user.email,
      user.fullName,
      membership?.tenantId ?? null,
      membership?.role ?? null,
      user.isPlatformAdmin,
      null,
    );
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: { include: { tenant: { include: { plan: true } } }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!user) {
      throw new UnauthorizedException('Account no longer exists');
    }
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      isPlatformAdmin: user.isPlatformAdmin,
      memberships: user.memberships.map((m) => ({
        tenantId: m.tenantId,
        role: m.role,
        businessName: m.tenant.businessName,
        subscriptionStatus: m.tenant.subscriptionStatus,
        trialEndsAt: m.tenant.trialEndsAt,
        plan: m.tenant.plan ? { code: m.tenant.plan.code, name: m.tenant.plan.name } : null,
      })),
    };
  }

  private async buildAuthResponse(
    userId: string,
    email: string,
    fullName: string,
    tenantId: string | null,
    role: Role | null,
    isPlatformAdmin: boolean,
    businessName: string | null,
  ) {
    const payload: JwtPayloadUser = {
      sub: userId,
      email,
      activeTenantId: tenantId,
      role,
      isPlatformAdmin,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.config.get<string>('JWT_ACCESS_EXPIRES_IN', '15m'),
    });
    const refreshToken = await this.jwtService.signAsync(payload, {
      secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      expiresIn: this.config.get<string>('JWT_REFRESH_EXPIRES_IN', '7d'),
    });

    return { accessToken, refreshToken, user: { id: userId, email, fullName, role, businessName } };
  }
}