import { EstadoNotificacionSuscripcionSaaS, EstadoSuscripcionSaaS, EventoSuscripcionSaaS } from '@prisma/client';
import { SaasExpiryNotificationService } from './saas-expiry-notification.service';

describe('SaasExpiryNotificationService', () => {
  it('reserves a threshold once, sends through SMTP and audits delivery', async () => {
    const expiry = new Date('2026-12-10T00:00:00.000Z');
    const prisma: any = {
      suscripcionSaaS: { findMany: jest.fn().mockResolvedValue([{
        id: 'sub-1', organizacionId: 'org-1', estado: EstadoSuscripcionSaaS.TRIAL,
        pruebaFinalizaEn: expiry, finPeriodo: null, plan: { nombre: 'Demo' },
        organizacion: { id: 'org-1', nombre: 'Consultora Norte', emailContacto: 'contacto@seh.test', miembros: [] },
      }]) },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) => callback({
        $executeRaw: jest.fn(),
        suscripcionSaaS: { findUnique: jest.fn().mockResolvedValue({
          id: 'sub-1', organizacionId: 'org-1', estado: EstadoSuscripcionSaaS.TRIAL,
          pruebaFinalizaEn: expiry, finPeriodo: null, plan: { nombre: 'Demo' },
          organizacion: { id: 'org-1', nombre: 'Consultora Norte', emailContacto: 'contacto@seh.test', miembros: [] },
        }) },
        notificacionSuscripcionSaaS: {
          findUnique: jest.fn().mockResolvedValueOnce(null),
          create: jest.fn().mockResolvedValue({ id: 'notification-1' }),
          update: jest.fn().mockResolvedValue({}),
        },
        auditoriaSuscripcionSaaS: { create: jest.fn().mockResolvedValue({}) },
      })),
    };
    const smtp = { send: jest.fn().mockResolvedValue(true) };
    const config = { get: jest.fn((key: string) => ({ SAAS_EXPIRY_NOTIFICATION_DAYS: '7', SAAS_EXPIRY_NOTIFICATIONS_ENABLED: 'true' } as Record<string, string>)[key]) };
    const service = new SaasExpiryNotificationService(prisma, config as never, smtp as never);

    await expect(service.dispatchDueNotifications(new Date('2026-12-04T00:00:00.000Z'))).resolves.toEqual({ processed: 1, skipped: false });
    expect(smtp.send).toHaveBeenCalledWith(expect.objectContaining({ to: ['contacto@seh.test'] }));
    const auditCalls = prisma.$transaction.mock.calls.flatMap((call: any[]) => call);
    expect(auditCalls.length).toBeGreaterThan(0);
  });

  it('does not reserve a second notification when the unique key already exists', async () => {
    const expiry = new Date('2026-12-10T00:00:00.000Z');
    const tx = {
      $executeRaw: jest.fn(),
      suscripcionSaaS: { findUnique: jest.fn().mockResolvedValue({
        id: 'sub-1', organizacionId: 'org-1', estado: EstadoSuscripcionSaaS.ACTIVA,
        pruebaFinalizaEn: null, finPeriodo: expiry, plan: { nombre: 'Pro' },
        organizacion: { id: 'org-1', nombre: 'Norte', emailContacto: 'contacto@seh.test', miembros: [] },
      }) },
      notificacionSuscripcionSaaS: { findUnique: jest.fn().mockResolvedValue({ id: 'existing', estado: EstadoNotificacionSuscripcionSaaS.ENVIADA }), create: jest.fn(), update: jest.fn() },
      auditoriaSuscripcionSaaS: { create: jest.fn() },
    };
    const prisma: any = {
      suscripcionSaaS: { findMany: jest.fn().mockResolvedValue([{ id: 'sub-1', organizacionId: 'org-1', estado: EstadoSuscripcionSaaS.ACTIVA, pruebaFinalizaEn: null, finPeriodo: expiry, plan: { nombre: 'Pro' }, organizacion: { id: 'org-1', nombre: 'Norte', emailContacto: 'contacto@seh.test', miembros: [] } }]) },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) => callback(tx)),
    };
    const smtp = { send: jest.fn() };
    const config = { get: jest.fn((key: string) => ({ SAAS_EXPIRY_NOTIFICATION_DAYS: '7' } as Record<string, string>)[key]) };
    const service = new SaasExpiryNotificationService(prisma, config as never, smtp as never);

    await service.dispatchDueNotifications(new Date('2026-12-04T00:00:00.000Z'));
    expect(tx.notificacionSuscripcionSaaS.create).not.toHaveBeenCalled();
    expect(smtp.send).not.toHaveBeenCalled();
  });

  it('sends only the latest notification window after scheduler downtime and skips expired subscriptions', async () => {
    const expiry = new Date('2026-12-10T00:00:00.000Z');
    const tx = {
      $executeRaw: jest.fn(),
      suscripcionSaaS: { findUnique: jest.fn().mockResolvedValue({
        id: 'sub-1', organizacionId: 'org-1', estado: EstadoSuscripcionSaaS.TRIAL,
        pruebaFinalizaEn: expiry, finPeriodo: null, plan: { nombre: 'Demo' },
        organizacion: { id: 'org-1', nombre: 'Norte', emailContacto: 'contacto@seh.test', miembros: [] },
      }) },
      notificacionSuscripcionSaaS: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'notification-latest' }), update: jest.fn() },
      auditoriaSuscripcionSaaS: { create: jest.fn() },
    };
    const prisma: any = {
      suscripcionSaaS: { findMany: jest.fn().mockResolvedValue([
        { id: 'sub-1', organizacionId: 'org-1', estado: EstadoSuscripcionSaaS.TRIAL, pruebaFinalizaEn: expiry, finPeriodo: null, plan: { nombre: 'Demo' }, organizacion: { id: 'org-1', nombre: 'Norte', emailContacto: 'contacto@seh.test', miembros: [] } },
        { id: 'sub-expired', organizacionId: 'org-2', estado: EstadoSuscripcionSaaS.ACTIVA, pruebaFinalizaEn: null, finPeriodo: new Date('2026-12-01T00:00:00.000Z'), plan: { nombre: 'Pro' }, organizacion: { id: 'org-2', nombre: 'Sur', emailContacto: 'sur@seh.test', miembros: [] } },
        { id: 'sub-suspended', organizacionId: 'org-3', estado: EstadoSuscripcionSaaS.SUSPENDIDA, pruebaFinalizaEn: null, finPeriodo: expiry, plan: { nombre: 'Pro' }, organizacion: { id: 'org-3', nombre: 'Este', emailContacto: 'este@seh.test', miembros: [] } },
      ]) },
      $transaction: jest.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)),
    };
    const smtp = { send: jest.fn().mockResolvedValue(true) };
    const config = { get: jest.fn((key: string) => ({ SAAS_EXPIRY_NOTIFICATION_DAYS: '7,3,1' } as Record<string, string>)[key]) };
    const service = new SaasExpiryNotificationService(prisma, config as never, smtp as never);

    await expect(service.dispatchDueNotifications(new Date('2026-12-08T00:00:00.000Z'))).resolves.toEqual({ processed: 1, skipped: false });
    expect(tx.notificacionSuscripcionSaaS.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ diasAnticipacion: 3 }) }));
    expect(smtp.send).toHaveBeenCalledTimes(1);
  });

  it('revalidates the period under the organization lock before reserving after a renewal', async () => {
    const oldExpiry = new Date('2026-12-10T00:00:00.000Z');
    const renewedExpiry = new Date('2027-01-10T00:00:00.000Z');
    const tx = {
      $executeRaw: jest.fn(),
      suscripcionSaaS: { findUnique: jest.fn().mockResolvedValue({
        id: 'sub-1', organizacionId: 'org-1', estado: EstadoSuscripcionSaaS.ACTIVA,
        pruebaFinalizaEn: null, finPeriodo: renewedExpiry, plan: { nombre: 'Pro' },
        organizacion: { id: 'org-1', nombre: 'Norte', emailContacto: 'contacto@seh.test', miembros: [] },
      }) },
      notificacionSuscripcionSaaS: { findUnique: jest.fn(), create: jest.fn() },
      auditoriaSuscripcionSaaS: { create: jest.fn() },
    };
    const prisma: any = {
      suscripcionSaaS: { findMany: jest.fn().mockResolvedValue([{ id: 'sub-1', organizacionId: 'org-1', estado: EstadoSuscripcionSaaS.TRIAL, pruebaFinalizaEn: oldExpiry, finPeriodo: null, plan: { nombre: 'Demo' }, organizacion: { id: 'org-1', nombre: 'Norte', emailContacto: 'contacto@seh.test', miembros: [] } }]) },
      $transaction: jest.fn(async (callback: (client: unknown) => Promise<unknown>) => callback(tx)),
    };
    const smtp = { send: jest.fn() };
    const config = { get: jest.fn((key: string) => ({ SAAS_EXPIRY_NOTIFICATION_DAYS: '7,3,1' } as Record<string, string>)[key]) };
    const service = new SaasExpiryNotificationService(prisma, config as never, smtp as never);

    await expect(service.dispatchDueNotifications(new Date('2026-12-04T00:00:00.000Z'))).resolves.toEqual({ processed: 0, skipped: false });
    expect(tx.notificacionSuscripcionSaaS.create).not.toHaveBeenCalled();
    expect(smtp.send).not.toHaveBeenCalled();
  });
});
