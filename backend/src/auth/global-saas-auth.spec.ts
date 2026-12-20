import * as bcrypt from 'bcrypt';
import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

describe('Autenticación global de Administrador SaaS', () => {
  const prisma = {
    usuario: { findUnique: jest.fn(), update: jest.fn() },
    administradorSaaS: { findFirst: jest.fn() },
  };
  const jwt = { signAsync: jest.fn() };
  const config = { get: jest.fn().mockReturnValue(undefined) };
  const tenancy = { resolveForUser: jest.fn() };
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    jwt.signAsync.mockResolvedValueOnce('global-access-token').mockResolvedValueOnce('global-refresh-token');
    prisma.usuario.update.mockResolvedValue(undefined);
    service = new AuthService(prisma as never, jwt as never, config as never, tenancy as never);
  });

  it('inicia sesión sin resolver un contexto operativo ni empresa', async () => {
    const password = await bcrypt.hash('Una contraseña global suficientemente larga', 4);
    prisma.usuario.findUnique.mockResolvedValue({
      id: 'global-admin', email: 'jconti@creativewebsite.com.ar', password,
      nombre: 'Administrador', apellido: 'SaaS', rol: 'ADMIN_SAAS', activo: true,
      empresaId: null, requiereVerificacionEmail: false, emailVerificadoEn: new Date(),
      tokenVersion: 0, refreshToken: null, empresa: null,
    });
    prisma.administradorSaaS.findFirst.mockResolvedValue({ id: 'grant-1' });

    const result = await service.login({ email: 'jconti@creativewebsite.com.ar', password: 'Una contraseña global suficientemente larga' });

    expect(result.usuario).toEqual(expect.objectContaining({ rol: 'ADMIN_SAAS', empresaId: null }));
    expect(result.accessToken).toBe('global-access-token');
    expect(tenancy.resolveForUser).not.toHaveBeenCalled();
    expect(jwt.signAsync).toHaveBeenCalledWith(expect.objectContaining({ empresaId: null, rol: 'ADMIN_SAAS' }), expect.anything());
  });

  it('rechaza el login cuando la autorización SaaS fue revocada', async () => {
    const password = await bcrypt.hash('Una contraseña global suficientemente larga', 4);
    prisma.usuario.findUnique.mockResolvedValue({
      id: 'global-admin', email: 'jconti@creativewebsite.com.ar', password,
      nombre: 'Administrador', apellido: 'SaaS', rol: 'ADMIN_SAAS', activo: true,
      empresaId: null, requiereVerificacionEmail: false, emailVerificadoEn: new Date(),
      tokenVersion: 1, refreshToken: null, empresa: null,
    });
    prisma.administradorSaaS.findFirst.mockResolvedValue(null);

    await expect(service.login({ email: 'jconti@creativewebsite.com.ar', password: 'Una contraseña global suficientemente larga' }))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(tenancy.resolveForUser).not.toHaveBeenCalled();
  });
});
