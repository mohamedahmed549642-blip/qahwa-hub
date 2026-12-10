import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { Role } from '@prisma/client';
import { IS_PUBLIC_KEY, ROLES_KEY, JwtPayloadUser } from './decorators';

/**
 * Global JWT guard. Public endpoints are marked with @Public().
 * The validated JWT payload becomes request.user — including the active
 * tenantId and role, which every service uses for tenant scoping.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    return super.canActivate(context);
  }

  handleRequest<TUser = any>(err: any, user: any): TUser {
    if (err || !user) {
      throw err || new UnauthorizedException('Authentication required');
    }
    return user as TUser;
  }
}

/** Checks the @Roles(...) metadata against the user's role in the active tenant. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const { user } = context.switchToHttp().getRequest();
    if (!user) return false;
    if (user.isPlatformAdmin) return true;
    if (!user.activeTenantId || !user.role) {
      throw new ForbiddenException('No active business for this account');
    }
    if (!required.includes(user.role)) {
      throw new ForbiddenException('Your role does not allow this action');
    }
    return true;
  }
}

/** Extracts the tenant scope for a request — the ONLY source of tenantId. */
export function requireTenantId(user: JwtPayloadUser): string {
  if (!user?.activeTenantId) {
    throw new ForbiddenException('No active business for this account');
  }
  return user.activeTenantId;
}