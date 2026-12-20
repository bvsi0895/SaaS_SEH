import { ForbiddenException } from '@nestjs/common';
import { SaasAdminGuard } from './saas-admin.guard';

describe('SaasAdminGuard', () => {
  const parentGuard = Object.getPrototypeOf(SaasAdminGuard.prototype);

  afterEach(() => jest.restoreAllMocks());

  it('autoriza sólo la identidad global activa', async () => {
    jest.spyOn(parentGuard, 'canActivate').mockResolvedValue(true);
    const prisma = { administradorSaaS: { findFirst: jest.fn().mockResolvedValue({ id: 'grant-1' }) } };
    const guard = new SaasAdminGuard(prisma as never);
    const request = { user: { id: 'global-admin' } };
    const context = { switchToHttp: () => ({ getRequest: () => request }) };

    await expect(guard.canActivate(context as never)).resolves.toBe(true);
    expect(prisma.administradorSaaS.findFirst).toHaveBeenCalledWith({
      where: { usuarioId: 'global-admin', activo: true, usuario: { activo: true, empresaId: null, rol: 'ADMIN_SAAS' } },
      select: { id: true },
    });
  });

  it('deniega una identidad sin autorización activa', async () => {
    jest.spyOn(parentGuard, 'canActivate').mockResolvedValue(true);
    const prisma = { administradorSaaS: { findFirst: jest.fn().mockResolvedValue(null) } };
    const guard = new SaasAdminGuard(prisma as never);
    const context = { switchToHttp: () => ({ getRequest: () => ({ user: { id: 'revoked-admin' } }) }) };

    await expect(guard.canActivate(context as never)).rejects.toBeInstanceOf(ForbiddenException);
  });
});
