import { ConflictException, ForbiddenException } from '@nestjs/common';
import { EstadoSuscripcionSaaS, EventoSuscripcionSaaS } from '@prisma/client';
import { SaasCommercialService } from './saas-commercial.service';

const activePlan = { id: 'plan-1', codigo: 'PROFESIONAL', nombre: 'Profesional', maxUsuarios: 2, maxEmpresas: 1, activo: true };

describe('SaasCommercialService', () => {
  const config = { get: jest.fn().mockReturnValue(undefined) };

  it('blocks suspended and expired subscriptions but allows active subscriptions', async () => {
    const prisma = { suscripcionSaaS: { findUnique: jest.fn() } };
    const service = new SaasCommercialService(prisma as never, config as never);

    prisma.suscripcionSaaS.findUnique.mockResolvedValue({ estado: EstadoSuscripcionSaaS.SUSPENDIDA, plan: activePlan });
    await expect(service.assertOperationalAccess('org-a')).rejects.toBeInstanceOf(ForbiddenException);

    prisma.suscripcionSaaS.findUnique.mockResolvedValue({ estado: EstadoSuscripcionSaaS.CANCELADA, plan: activePlan });
    await expect(service.assertOperationalAccess('org-a')).rejects.toBeInstanceOf(ForbiddenException);

    prisma.suscripcionSaaS.findUnique.mockResolvedValue({
      estado: EstadoSuscripcionSaaS.TRIAL,
      pruebaFinalizaEn: new Date(Date.now() - 60_000),
      finPeriodo: null,
      plan: activePlan,
    });
    await expect(service.assertOperationalAccess('org-a')).rejects.toBeInstanceOf(ForbiddenException);

    prisma.suscripcionSaaS.findUnique.mockResolvedValue({
      id: 'sub-1', organizacionId: 'org-a', estado: EstadoSuscripcionSaaS.ACTIVA,
      inicio: new Date(), finPeriodo: null, pruebaFinalizaEn: null, motivo: null, plan: activePlan,
    });
    await expect(service.assertOperationalAccess('org-a')).resolves.toEqual(expect.objectContaining({ estadoEfectivo: EstadoSuscripcionSaaS.ACTIVA }));
  });

  it('uses a transaction-scoped advisory lock before enforcing concurrent limits', async () => {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(0),
      suscripcionSaaS: { findUnique: jest.fn().mockResolvedValue({ estado: EstadoSuscripcionSaaS.ACTIVA, plan: activePlan }) },
      organizacionMiembro: { count: jest.fn().mockResolvedValue(2) },
      organizacionEmpresa: { count: jest.fn() },
    };
    const service = new SaasCommercialService({} as never, config as never);

    await expect(service.assertCapacityInTransaction(tx as never, 'org-a', 'usuarios')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.organizacionMiembro.count).toHaveBeenCalledWith({ where: { organizacionId: 'org-a', activa: true } });
  });

  it('records commercial transitions through the audit relation', async () => {
    const tx = {
      suscripcionSaaS: {
        findUnique: jest.fn().mockResolvedValue({ id: 'sub-1', organizacionId: 'org-a', estado: EstadoSuscripcionSaaS.SUSPENDIDA, planId: activePlan.id }),
        update: jest.fn().mockResolvedValue({ id: 'sub-1', organizacionId: 'org-a', estado: EstadoSuscripcionSaaS.ACTIVA, planId: activePlan.id, inicio: new Date(), finPeriodo: null, pruebaFinalizaEn: null, motivo: null, plan: activePlan }),
      },
      planSaaS: { findFirst: jest.fn().mockResolvedValue(activePlan) },
      auditoriaSuscripcionSaaS: { create: jest.fn() },
    };
    const prisma = { $transaction: jest.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) };
    const service = new SaasCommercialService(prisma as never, config as never);

    await service.activate('org-a', 'admin-1', undefined, undefined, 'Regularización comercial');
    expect(tx.auditoriaSuscripcionSaaS.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ evento: EventoSuscripcionSaaS.REACTIVADA, estadoNuevo: EstadoSuscripcionSaaS.ACTIVA, actorUsuarioId: 'admin-1', motivo: 'Regularización comercial' }),
    }));
  });

  it('stores activation and renewal dates at the canonical UTC calendar date', async () => {
    const initial = {
      id: 'sub-1', organizacionId: 'org-a', estado: EstadoSuscripcionSaaS.TRIAL, planId: activePlan.id,
      inicio: new Date('2027-01-01T12:00:00.000Z'), finPeriodo: null, pruebaFinalizaEn: new Date('2027-01-15T12:00:00.000Z'), motivo: null, plan: activePlan,
    };
    const activated = { ...initial, estado: EstadoSuscripcionSaaS.ACTIVA, finPeriodo: new Date('2027-01-31T12:00:00.000Z'), pruebaFinalizaEn: null };
    const activateTx = {
      suscripcionSaaS: { findUnique: jest.fn().mockResolvedValue(initial), update: jest.fn().mockResolvedValue(activated) },
      planSaaS: { findFirst: jest.fn().mockResolvedValue(activePlan) },
      auditoriaSuscripcionSaaS: { create: jest.fn() },
    };
    const activatePrisma = { $transaction: jest.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(activateTx)) };
    const activateService = new SaasCommercialService(activatePrisma as never, config as never);

    await activateService.activate('org-a', 'admin-1', undefined, new Date('2027-01-31T00:00:00.000Z'), 'Alta comercial');
    expect(activateTx.suscripcionSaaS.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ finPeriodo: new Date('2027-01-31T12:00:00.000Z') }),
    }));

    const renewed = { ...activated, finPeriodo: new Date('2027-02-28T12:00:00.000Z') };
    const renewTx = {
      suscripcionSaaS: { findUnique: jest.fn().mockResolvedValue({ ...activated, finPeriodo: null }), update: jest.fn().mockResolvedValue(renewed) },
      planSaaS: { findFirst: jest.fn().mockResolvedValue(activePlan) },
      auditoriaSuscripcionSaaS: { create: jest.fn() },
    };
    const renewPrisma = { $transaction: jest.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(renewTx)) };
    const renewService = new SaasCommercialService(renewPrisma as never, config as never);

    await renewService.renew('org-a', 'admin-1', new Date('2027-02-28T00:00:00.000Z'), undefined, 'Renovación');
    expect(renewTx.suscripcionSaaS.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ finPeriodo: new Date('2027-02-28T12:00:00.000Z') }),
    }));
  });

  it('keeps demo duration and remaining days independent of the process timezone', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-01T09:00:00.000Z'));
    try {
      const end = new Date('2027-01-16T09:00:00.000Z');
      const tx = {
        planSaaS: { findFirst: jest.fn().mockResolvedValue({ ...activePlan, codigo: 'DEMO_15_DIAS' }) },
        suscripcionSaaS: {
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({ id: 'sub-demo', organizacionId: 'org-demo', estado: EstadoSuscripcionSaaS.TRIAL, inicio: new Date('2027-01-01T09:00:00.000Z'), finPeriodo: null, pruebaFinalizaEn: end, motivo: null, plan: { ...activePlan, codigo: 'DEMO_15_DIAS' } }),
          findUniqueOrThrow: jest.fn(),
        },
        auditoriaSuscripcionSaaS: { create: jest.fn() },
      };
      const prisma = { $transaction: jest.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) };
      const service = new SaasCommercialService(prisma as never, config as never);

      const status = await service.startTrial('org-demo', 'admin-1', undefined, 15);
      expect(status.pruebaFinalizaEn).toEqual(end);
      expect(status.diasRestantes).toBe(15);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps trial changes and their audit entry in one transaction', async () => {
    const tx = {
      planSaaS: { findFirst: jest.fn().mockResolvedValue({ ...activePlan, codigo: 'DEMO_15_DIAS' }) },
      suscripcionSaaS: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'sub-2', organizacionId: 'org-b', estado: EstadoSuscripcionSaaS.TRIAL, inicio: new Date(), finPeriodo: null, pruebaFinalizaEn: new Date(Date.now() + 86_400_000), motivo: null, plan: activePlan }) },
      auditoriaSuscripcionSaaS: { create: jest.fn().mockRejectedValue(new Error('audit failed')) },
    };
    const prisma = { $transaction: jest.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) };
    const service = new SaasCommercialService(prisma as never, config as never);

    await expect(service.startTrial('org-b', 'admin-1', undefined, 7, 'Cortesía aprobada')).rejects.toThrow('audit failed');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.suscripcionSaaS.create).toHaveBeenCalledTimes(1);
    expect(tx.auditoriaSuscripcionSaaS.create).toHaveBeenCalledTimes(1);
  });

  it('reports remaining days from the authoritative subscription expiry', async () => {
    const expiry = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const prisma = { suscripcionSaaS: { findUnique: jest.fn().mockResolvedValue({
      id: 'sub-1', organizacionId: 'org-a', estado: EstadoSuscripcionSaaS.TRIAL,
      inicio: new Date(), finPeriodo: null, pruebaFinalizaEn: expiry, motivo: null, plan: activePlan,
    }) } };
    const service = new SaasCommercialService(prisma as never, config as never);

    await expect(service.getOrganizationStatus('org-a')).resolves.toEqual(expect.objectContaining({ diasRestantes: 2 }));
  });

  it('rejects invalid commercial transitions and makes renewal idempotent', async () => {
    const current = { id: 'sub-1', organizacionId: 'org-a', estado: EstadoSuscripcionSaaS.CANCELADA, planId: activePlan.id, inicio: new Date(), finPeriodo: null, pruebaFinalizaEn: null, motivo: null, plan: activePlan };
    const invalidTx = { $executeRaw: jest.fn(), suscripcionSaaS: { findUnique: jest.fn().mockResolvedValue(current) }, planSaaS: { findFirst: jest.fn().mockResolvedValue(activePlan) }, auditoriaSuscripcionSaaS: { create: jest.fn() } };
    const invalidPrisma = { $transaction: jest.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(invalidTx)) };
    const invalidService = new SaasCommercialService(invalidPrisma as never, config as never);
    await expect(invalidService.suspend('org-a', 'admin-1', 'No corresponde')).rejects.toBeInstanceOf(ConflictException);

    const active = { ...current, estado: EstadoSuscripcionSaaS.ACTIVA, finPeriodo: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) };
    const tx = { $executeRaw: jest.fn(), suscripcionSaaS: { findUnique: jest.fn().mockResolvedValue(active) }, planSaaS: { findFirst: jest.fn().mockResolvedValue(activePlan) }, auditoriaSuscripcionSaaS: { create: jest.fn() } };
    const prisma = { $transaction: jest.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)) };
    const service = new SaasCommercialService(prisma as never, config as never);
    await service.renew('org-a', 'admin-1', active.finPeriodo, undefined, 'Reintento de renovación');
    expect(tx.suscripcionSaaS.findUnique).toHaveBeenCalledWith({ where: { organizacionId: 'org-a' }, include: { plan: true } });
    expect(tx.auditoriaSuscripcionSaaS.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ evento: EventoSuscripcionSaaS.OPERACION_IDEMPOTENTE }) }));
  });

  it('devuelve 409 y no invalida la sesión del último administrador', async () => {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(0),
      administradorSaaS: {
        findFirst: jest.fn().mockResolvedValue({ id: 'grant-1', usuarioId: 'admin-1' }),
        count: jest.fn().mockResolvedValue(1),
        update: jest.fn(),
      },
      usuario: { update: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)),
    };
    const service = new SaasCommercialService(prisma as never, config as never);

    await expect(service.revokeAdministrator('admin-1')).rejects.toBeInstanceOf(ConflictException);
    expect(tx.administradorSaaS.update).not.toHaveBeenCalled();
    expect(tx.usuario.update).not.toHaveBeenCalled();
  });

  it('revoca el permiso SaaS e invalida las sesiones existentes cuando queda otro administrador', async () => {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(0),
      administradorSaaS: {
        findFirst: jest.fn().mockResolvedValue({ id: 'grant-1', usuarioId: 'admin-1' }),
        count: jest.fn().mockResolvedValue(2),
        update: jest.fn(),
      },
      usuario: { update: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)),
    };
    const service = new SaasCommercialService(prisma as never, config as never);

    await expect(service.revokeAdministrator('admin-1')).resolves.toEqual({ usuarioId: 'admin-1', activo: false });
    expect(tx.administradorSaaS.update).toHaveBeenCalledWith({ where: { id: 'grant-1' }, data: { activo: false } });
    expect(tx.usuario.update).toHaveBeenCalledWith({ where: { id: 'admin-1' }, data: { tokenVersion: { increment: 1 }, refreshToken: null } });
  });

  it('serializa revocaciones concurrentes y conserva al último administrador', async () => {
    const activeAdministrators = new Set(['admin-1', 'admin-2']);
    type Release = () => void;
    let lockTail = Promise.resolve();
    const acquireLock = async (): Promise<Release> => {
      const previous = lockTail;
      let release!: Release;
      lockTail = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      return release;
    };

    const prisma = {
      $transaction: jest.fn(async (callback: (client: unknown) => Promise<unknown>) => {
        let release: Release | undefined;
        const tx = {
          $executeRaw: jest.fn(async () => {
            release = await acquireLock();
            return 0;
          }),
          administradorSaaS: {
            findFirst: jest.fn(async ({ where }: { where: { usuarioId: string } }) => activeAdministrators.has(where.usuarioId)
              ? { id: `grant-${where.usuarioId}`, usuarioId: where.usuarioId }
              : null),
            count: jest.fn(async () => activeAdministrators.size),
            update: jest.fn(async ({ where }: { where: { id: string } }) => {
              activeAdministrators.delete(where.id.replace('grant-', ''));
              return undefined;
            }),
          },
          usuario: { update: jest.fn().mockResolvedValue(undefined) },
        };
        try {
          return await callback(tx);
        } finally {
          release?.();
        }
      }),
    };
    const service = new SaasCommercialService(prisma as never, config as never);

    const results = await Promise.allSettled([
      service.revokeAdministrator('admin-1'),
      service.revokeAdministrator('admin-2'),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected' && result.reason instanceof ConflictException)).toHaveLength(1);
    expect(activeAdministrators.size).toBe(1);
  });
});


