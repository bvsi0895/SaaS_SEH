import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isGlobalSaasIdentity, JwtAuthGuard } from './jwt-auth.guard';

describe('global SaaS identity classification', () => {
  it('recognizes only a role ADMIN_SAAS without an operational company', () => {
    expect(isGlobalSaasIdentity({ rol: 'ADMIN_SAAS', empresaId: null })).toBe(true);
    expect(isGlobalSaasIdentity({ rol: 'ADMIN_SAAS', empresaId: 'company-1' })).toBe(false);
    expect(isGlobalSaasIdentity({ rol: 'TECNICO', empresaId: null })).toBe(false);
  });
});

describe('JwtAuthGuard tenant context', () => {
  afterEach(() => jest.restoreAllMocks());

  it('rejects a global SaaS identity before resolving any tenant on operational routes', async () => {
    const parentGuard = Object.getPrototypeOf(JwtAuthGuard.prototype);
    jest.spyOn(parentGuard, 'canActivate').mockResolvedValue(true);
    const tenancy = { resolveForUser: jest.fn() };
    const commercial = { assertOperationalAccess: jest.fn() };
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) };
    const guard = new JwtAuthGuard(reflector as never, tenancy as never, commercial as never);
    const request = { headers: {}, user: { id: 'global-admin', rol: 'ADMIN_SAAS', empresaId: null } };
    const context = { switchToHttp: () => ({ getRequest: () => request }), getHandler: () => undefined, getClass: () => undefined };

    await expect(guard.canActivate(context as never)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(tenancy.resolveForUser).not.toHaveBeenCalled();
    expect(commercial.assertOperationalAccess).not.toHaveBeenCalled();
  });

  it('attaches the resolved access ID to every protected request', async () => {
    const tenancy = { resolveForUser: jest.fn().mockResolvedValue({ accesoEmpresaId: 'access-1', empresaId: 'company-1' }) };
    const request = { headers: {}, user: { id: 'user-1', empresaId: 'company-1' } };
    const commercial = { assertOperationalAccess: jest.fn().mockResolvedValue(undefined) };
    const guard = new JwtAuthGuard(new Reflector(), tenancy as never, commercial as never);

    await (guard as never as { attachTenantContext: (request: { user: { id: string; empresaId: string } }, context?: string) => Promise<void> }).attachTenantContext(request);
    expect(request.user).toEqual(expect.objectContaining({ accesoEmpresaId: 'access-1' }));
  });

  it('rejects a protected request when context resolution does not provide an access ID', async () => {
    const tenancy = { resolveForUser: jest.fn().mockResolvedValue({ empresaId: 'company-1' }) };
    const request = { headers: {}, user: { id: 'user-1', empresaId: 'company-1' } };
    const commercial = { assertOperationalAccess: jest.fn().mockResolvedValue(undefined) };
    const guard = new JwtAuthGuard(new Reflector(), tenancy as never, commercial as never);

    await expect((guard as never as { attachTenantContext: (request: { user: { id: string; empresaId: string } }, context?: string) => Promise<void> }).attachTenantContext(request)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

