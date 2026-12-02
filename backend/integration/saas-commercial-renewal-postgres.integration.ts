import { strict as assert } from 'node:assert';
import { ConflictException } from '@nestjs/common';
import { EstadoSuscripcionSaaS, PrismaClient, Rol, RolOrganizacion, TipoOrganizacion } from '@prisma/client';
import { SaasCommercialService } from '../src/saas/saas-commercial.service';
import { SaasExpiryNotificationService } from '../src/saas/saas-expiry-notification.service';

const prisma = new PrismaClient();
const ids = {
  org: '00000000-0000-4000-8000-000000001401', company: '00000000-0000-4000-8000-000000001402',
  relation: '00000000-0000-4000-8000-000000001403', actor: '00000000-0000-4000-8000-000000001404',
  member: '00000000-0000-4000-8000-000000001405',
  legacyOrg: '00000000-0000-4000-8000-000000001406', legacyCompany: '00000000-0000-4000-8000-000000001407',
  legacyRelation: '00000000-0000-4000-8000-000000001408', legacyActor: '00000000-0000-4000-8000-000000001409', legacyMember: '00000000-0000-4000-8000-000000001410',
};
const config = { get: (key: string) => ({ SAAS_TRIAL_DAYS: '15', SAAS_EXPIRY_NOTIFICATION_DAYS: '7,3,1', SAAS_EXPIRY_NOTIFICATIONS_ENABLED: 'true' } as Record<string, string>)[key] };
const commercial = new SaasCommercialService(prisma as never, config as never);
const smtp = { send: async () => true };
const notifications = new SaasExpiryNotificationService(prisma as never, config as never, smtp as never);

async function cleanup() {
  await prisma.notificacionSuscripcionSaaS.deleteMany({ where: { organizacionId: { in: [ids.org, ids.legacyOrg] } } });
  await prisma.auditoriaSuscripcionSaaS.deleteMany({ where: { organizacionId: { in: [ids.org, ids.legacyOrg] } } });
  await prisma.suscripcionSaaS.deleteMany({ where: { organizacionId: { in: [ids.org, ids.legacyOrg] } } });
  await prisma.organizacionMiembro.deleteMany({ where: { id: { in: [ids.member, ids.legacyMember] } } });
  await prisma.usuario.deleteMany({ where: { id: { in: [ids.actor, ids.legacyActor] } } });
  await prisma.organizacionEmpresa.deleteMany({ where: { id: { in: [ids.relation, ids.legacyRelation] } } });
  await prisma.organizacion.deleteMany({ where: { id: { in: [ids.org, ids.legacyOrg] } } });
  await prisma.empresa.deleteMany({ where: { id: { in: [ids.company, ids.legacyCompany] } } });
}

async function createOrganization(input: { org: string; company: string; relation: string; actor: string; member: string; name: string; email: string }) {
  await prisma.empresa.create({ data: { id: input.company, nombre: `${input.name} empresa` } });
  await prisma.organizacion.create({ data: { id: input.org, nombre: input.name, tipo: TipoOrganizacion.CONSULTORA, emailContacto: input.email } });
  await prisma.organizacionEmpresa.create({ data: { id: input.relation, organizacionId: input.org, empresaId: input.company } });
  await prisma.usuario.create({ data: { id: input.actor, email: `${input.actor}@seh.test`, password: 'hash', nombre: 'Actor', apellido: 'SaaS', rol: Rol.ADMIN_EMPRESA, empresaId: input.company } });
  await prisma.organizacionMiembro.create({ data: { id: input.member, organizacionId: input.org, usuarioId: input.actor, rol: RolOrganizacion.OWNER } });
}

async function main() {
  await cleanup();
  try {
    await createOrganization({ org: ids.org, company: ids.company, relation: ids.relation, actor: ids.actor, member: ids.member, name: 'PR40 Comercial', email: 'comercial@pr40.test' });
    const trial = await commercial.startTrial(ids.org, ids.actor);
    assert.equal(trial.diasRestantes, 15);
    const concurrentTrial = await Promise.all([commercial.startTrial(ids.org, ids.actor), commercial.startTrial(ids.org, ids.actor)]);
    assert.equal(concurrentTrial.length, 2);
    assert.equal(await prisma.suscripcionSaaS.count({ where: { organizacionId: ids.org } }), 1, 'la demo concurrente debe ser idempotente');

    const activeEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const active = await commercial.activate(ids.org, ids.actor, undefined, activeEnd, 'Conversión de demo a cliente');
    assert.equal(active.estado, EstadoSuscripcionSaaS.ACTIVA);
    assert.equal(active.diasRestantes, 30);
    const renewalEnd = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
    const renewed = await Promise.all([commercial.renew(ids.org, ids.actor, renewalEnd, undefined, 'Renovación anual'), commercial.renew(ids.org, ids.actor, renewalEnd, undefined, 'Reintento concurrente')]);
    assert.equal(renewed.length, 2);
    assert.equal(await prisma.suscripcionSaaS.findUniqueOrThrow({ where: { organizacionId: ids.org } }).then((value) => value.estado), EstadoSuscripcionSaaS.ACTIVA);

    await commercial.suspend(ids.org, ids.actor, 'Pausa administrativa');
    await assert.rejects(commercial.suspend(ids.org, ids.actor, 'No debe repetirse'), (error: unknown) => error instanceof ConflictException);
    await commercial.renew(ids.org, ids.actor, new Date(Date.now() + 90 * 24 * 60 * 60 * 1000), undefined, 'Reactivación y renovación');

    await prisma.suscripcionSaaS.update({ where: { organizacionId: ids.org }, data: { estado: EstadoSuscripcionSaaS.ACTIVA, finPeriodo: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) } });
    await notifications.dispatchDueNotifications(new Date(Date.now()));
    await notifications.dispatchDueNotifications(new Date(Date.now()));
    assert.equal(await prisma.notificacionSuscripcionSaaS.count({ where: { organizacionId: ids.org } }), 1, 'la notificación debe reservarse una sola vez');
    assert.equal(await prisma.auditoriaSuscripcionSaaS.count({ where: { organizacionId: ids.org, evento: 'NOTIFICACION_VENCIMIENTO_ENVIADA' } }), 1);

    const countBeforeLateWindow = await prisma.notificacionSuscripcionSaaS.count({ where: { organizacionId: ids.org } });
    await prisma.suscripcionSaaS.update({ where: { organizacionId: ids.org }, data: { finPeriodo: new Date(Date.now() + 12 * 60 * 60 * 1000) } });
    await notifications.dispatchDueNotifications(new Date(Date.now()));
    const lateWindowNotification = await prisma.notificacionSuscripcionSaaS.findFirst({ where: { organizacionId: ids.org, diasAnticipacion: 1 } });
    assert.equal(await prisma.notificacionSuscripcionSaaS.count({ where: { organizacionId: ids.org } }), countBeforeLateWindow + 1, 'la reanudación debe reservar sólo la ventana más reciente');
    assert.equal(lateWindowNotification?.diasAnticipacion, 1);

    const countBeforeExpired = await prisma.notificacionSuscripcionSaaS.count({ where: { organizacionId: ids.org } });
    await prisma.suscripcionSaaS.update({ where: { organizacionId: ids.org }, data: { finPeriodo: new Date(Date.now() - 60 * 60 * 1000) } });
    await notifications.dispatchDueNotifications(new Date(Date.now()));
    assert.equal(await prisma.notificacionSuscripcionSaaS.count({ where: { organizacionId: ids.org } }), countBeforeExpired, 'una suscripción vencida no debe generar recordatorios atrasados');

    await prisma.suscripcionSaaS.update({ where: { organizacionId: ids.org }, data: { estado: EstadoSuscripcionSaaS.ACTIVA, finPeriodo: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000) } });
    const countBeforeReplacedPeriod = await prisma.notificacionSuscripcionSaaS.count({ where: { organizacionId: ids.org } });
    await notifications.dispatchDueNotifications(new Date(Date.now()));
    assert.equal(await prisma.notificacionSuscripcionSaaS.count({ where: { organizacionId: ids.org } }), countBeforeReplacedPeriod, 'el período reemplazado no debe reservarse');

    await createOrganization({ org: ids.legacyOrg, company: ids.legacyCompany, relation: ids.legacyRelation, actor: ids.legacyActor, member: ids.legacyMember, name: 'PR40 Legacy', email: 'legacy@pr40.test' });
    const legacyPlan = await prisma.planSaaS.findUniqueOrThrow({ where: { codigo: 'LEGACY_COMPAT' } });
    const legacySubscription = await prisma.suscripcionSaaS.create({ data: { id: '00000000-0000-4000-8000-000000001411', organizacionId: ids.legacyOrg, planId: legacyPlan.id, estado: EstadoSuscripcionSaaS.ACTIVA } });
    await assert.rejects(commercial.startTrial(ids.legacyOrg, ids.legacyActor), (error: unknown) => error instanceof ConflictException);
    const legacyRenewal = await commercial.renew(ids.legacyOrg, ids.legacyActor, new Date(Date.now() + 60 * 24 * 60 * 60 * 1000), undefined, 'Renovación compatible');
    assert.equal(legacyRenewal.plan.codigo, 'LEGACY_COMPAT');
    assert.equal((await prisma.suscripcionSaaS.findUniqueOrThrow({ where: { id: legacySubscription.id } })).planId, legacyPlan.id);
    assert.ok((await prisma.auditoriaSuscripcionSaaS.count({ where: { organizacionId: ids.org } })) >= 6);
    console.log('PR40 commercial PostgreSQL integration passed: remaining days, conversion, renewal, transitions, notifications, audit and LEGACY_COMPAT');
  } finally {
    await cleanup();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });
