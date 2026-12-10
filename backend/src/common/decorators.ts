import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Role } from '@prisma/client';

export const ROLES_KEY = 'wassally_roles';
export const IS_PUBLIC_KEY = 'wassally_public';

/** Marks an endpoint as public (no JWT required) — login, register, refresh. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Restricts an endpoint to the given roles (checked against the active tenant membership). */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Injects the authenticated user payload from the request. */
export const CurrentUser = createParamDecorator(
  (data: string | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user;
    return data ? user?.[data] : user;
  },
);

export interface JwtPayloadUser {
  sub: string;
  email: string;
  activeTenantId: string | null;
  role: Role | null;
  isPlatformAdmin: boolean;
}