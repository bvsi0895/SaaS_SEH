import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EstadoRelacionEmpresa,
  EstadoSuscripcionSaaS,
  EventoSuscripcionSaaS,
  Prisma,
  Rol,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { commercialDateCompare, normalizeCommercialDate, sameCommercialDate } from './commercial-date';

const DEFAULT_TRIAL_DAYS = 15;
type TransactionClient = Prisma.TransactionClient;

export interface SubscriptionStatus {
  id: string;
  organizacionId: string;
  estado: EstadoSuscripcionSaaS;
  estadoEfectivo: EstadoSuscripcionSaaS;
  inicio: Date;
  finPeriodo: Date | null;
  pruebaFinalizaEn: Date | null;
  diasRestantes: number | null;
  motivo: string | null;
  plan: { id: string; codigo: string; nombre: string; maxUsuarios: number; maxEmpresas: number };
}

@Injectable()
export class SaasCommercialService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private getTrialDays(requested?: number) {
    const configured = Number(this.config.get<string>('SAAS_TRIAL_DAYS') || DEFAULT_TRIAL_DAYS);
    const days = requested ?? configured;
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      throw new ConflictException('El período de prueba debe estar entre 1 y 365 días');
    }
    return days;
  }

  private effectiveState(subscription: { estado: EstadoSuscripcionSaaS; finPeriodo: Date | null; pruebaFinalizaEn: Date | null }) {
    const now = Date.now();
    if (subscription.estado === EstadoSuscripcionSaaS.TRIAL && subscription.pruebaFinalizaEn && subscription.pruebaFinalizaEn.getTime() <= now) {
      return EstadoSuscripcionSaaS.VENCIDA;
    }
    if (subscription.estado === EstadoSuscripcionSaaS.ACTIVA && subscription.finPeriodo && subscription.finPeriodo.getTime() <= now) {
      return EstadoSuscripcionSaaS.VENCIDA;
    }
    return subscription.estado;
  }

  private toStatus(subscription: any): SubscriptionStatus {
    const estadoEfectivo = this.effectiveState(subscription);
    const expiry = subscription.estado === EstadoSuscripcionSaaS.TRIAL
      ? subscription.pruebaFinalizaEn
      : subscription.estado === EstadoSuscripcionSaaS.ACTIVA
        ? subscription.finPeriodo
        : null;
    return {
      id: subscription.id,
      organizacionId: subscription.organizacionId,
      estado: subscription.estado,
      estadoEfectivo,
      inicio: subscription.inicio,
      finPeriodo: subscription.finPeriodo,
      pruebaFinalizaEn: subscription.pruebaFinalizaEn,
      diasRestantes: expiry ? Math.max(0, Math.ceil((expiry.getTime() - Date.now()) / (24 * 60 * 60 * 1000))) : null,
      motivo: subscription.motivo,
      plan: subscription.plan,
    };
  }

  async assertOperationalAccess(organizacionId: string) {
    const subscription = await this.prisma.suscripcionSaaS.findUnique({
      where: { organizacionId },
      include: { plan: true },
    });
    if (!subscription) throw new ForbiddenException('La organización no tiene una suscripción comercial activa');
    const state = this.effectiveState(subscription);
    const blockedStates: EstadoSuscripcionSaaS[] = [
      EstadoSuscripcionSaaS.SUSPENDIDA,
      EstadoSuscripcionSaaS.VENCIDA,
      EstadoSuscripcionSaaS.CANCELADA,
    ];
    if (!subscription.plan.activo || blockedStates.includes(state)) {
      throw new ForbiddenException('La cuenta comercial no habilita operaciones; regularice la suscripción');
    }
    return this.toStatus(subscription);
  }

  async revokeAdministrator(usuarioId: string) {
    return this.prisma.$transaction(async (tx) => {
      // Todas las revocaciones comparten este lock transaccional. Así, dos
      // solicitudes concurrentes no pueden observar el mismo último admin.
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended('saas-admin-revocations', 0))`);

      const administrator = await tx.administradorSaaS.findFirst({
        where: {
          usuarioId,
          activo: true,
          usuario: { activo: true, empresaId: null, rol: Rol.ADMIN_SAAS },
        },
        select: { id: true, usuarioId: true },
      });
      if (!administrator) throw new NotFoundException('Administrador SaaS no encontrado o ya revocado');

      const activeAdministrators = await tx.administradorSaaS.count({
        where: {
          activo: true,
          usuario: { activo: true, empresaId: null, rol: Rol.ADMIN_SAAS },
        },
      });
      if (activeAdministrators <= 1) {
        throw new ConflictException('No se puede revocar el último Administrador SaaS activo');
      }

      await tx.administradorSaaS.update({
        where: { id: administrator.id },
        data: { activo: false },
      });
      await tx.usuario.update({
        where: { id: usuarioId },
        data: { tokenVersion: { increment: 1 }, refreshToken: null },
      });

      return { usuarioId: administrator.usuarioId, activo: false };
    });
  }

  async getOrganizationStatus(organizacionId: string) {
    const subscription = await this.prisma.suscripcionSaaS.findUnique({
      where: { organizacionId },
      include: { plan: true },
    });
    if (!subscription) throw new NotFoundException('La organización no tiene una suscripción comercial');
    return this.toStatus(subscription);
  }

  async listOrganizations() {
    const organizations = await this.prisma.organizacion.findMany({
      orderBy: { nombre: 'asc' },
      include: {
        suscripcionSaaS: { include: { plan: true } },
        _count: { select: { miembros: true, empresas: true } },
      },
    });
    return organizations.map((organization) => ({
      id: organization.id,
      nombre: organization.nombre,
      tipo: organization.tipo,
      activa: organization.activa,
      miembros: organization._count.miembros,
      empresas: organization._count.empresas,
      suscripcion: organization.suscripcionSaaS ? this.toStatus(organization.suscripcionSaaS) : null,
    }));
  }

  async listPlans() {
    return this.prisma.planSaaS.findMany({ where: { activo: true }, orderBy: { maxEmpresas: 'asc' } });
  }

  private async findPlan(tx: PrismaService | TransactionClient, planId?: string) {
    const plan = planId
      ? await tx.planSaaS.findFirst({ where: { id: planId, activo: true } })
      : await tx.planSaaS.findFirst({ where: { codigo: 'DEMO_15_DIAS', activo: true } });
    if (!plan) throw new NotFoundException('Plan SaaS no encontrado o inactivo');
    return plan;
  }

  private async audit(
    tx: TransactionClient,
    subscription: { id: string; organizacionId: string; estado: EstadoSuscripcionSaaS; planId: string },
    event: EventoSuscripcionSaaS,
    actorUsuarioId: string,
    data: { estadoNuevo?: EstadoSuscripcionSaaS; planNuevoId?: string; motivo?: string },
  ) {
    await tx.auditoriaSuscripcionSaaS.create({
      data: {
        id: randomUUID(),
        suscripcionId: subscription.id,
        organizacionId: subscription.organizacionId,
        actorUsuarioId,
        evento: event,
        estadoAnterior: subscription.estado,
        estadoNuevo: data.estadoNuevo,
        planAnteriorId: subscription.planId,
        planNuevoId: data.planNuevoId,
        motivo: data.motivo,
      },
    });
  }

  private async lockOrganization(tx: TransactionClient, organizacionId: string) {
    if (typeof tx.$executeRaw === 'function') {
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${organizacionId}, 0))`);
    }
  }

  async startTrial(organizacionId: string, actorUsuarioId: string, planId?: string, requestedDays?: number, motivo?: string) {
    const days = this.getTrialDays(requestedDays);
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrganization(tx, organizacionId);
      const plan = await this.findPlan(tx, planId);
      const current = await tx.suscripcionSaaS.findUnique({ where: { organizacionId } });
      const now = new Date();
      if (current) {
        if (current.estado === EstadoSuscripcionSaaS.TRIAL && current.planId === plan.id && current.pruebaFinalizaEn && current.pruebaFinalizaEn > now) {
          return this.toStatus(await tx.suscripcionSaaS.findUniqueOrThrow({ where: { organizacionId }, include: { plan: true } }));
        }
        throw new ConflictException('La organización ya tiene una suscripción; no se puede reiniciar la demo');
      }
      const end = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
      const subscription = await tx.suscripcionSaaS.create({
        data: { id: randomUUID(), organizacionId, planId: plan.id, estado: EstadoSuscripcionSaaS.TRIAL, inicio: now, pruebaFinalizaEn: end, motivo: motivo || `${days} días de prueba` },
        include: { plan: true },
      });
      await this.audit(tx, subscription, EventoSuscripcionSaaS.CREADA, actorUsuarioId, { estadoNuevo: EstadoSuscripcionSaaS.TRIAL, planNuevoId: plan.id, motivo: motivo || `${days} días de prueba` });
      return this.toStatus(subscription);
    });
  }

  async activate(organizacionId: string, actorUsuarioId: string, planId?: string, finPeriodo?: Date, motivo?: string) {
    return this.transition(organizacionId, actorUsuarioId, EstadoSuscripcionSaaS.ACTIVA, EventoSuscripcionSaaS.ACTIVADA, planId, finPeriodo, motivo);
  }

  async suspend(organizacionId: string, actorUsuarioId: string, motivo?: string) {
    return this.transition(organizacionId, actorUsuarioId, EstadoSuscripcionSaaS.SUSPENDIDA, EventoSuscripcionSaaS.SUSPENDIDA, undefined, undefined, motivo);
  }

  async cancel(organizacionId: string, actorUsuarioId: string, motivo?: string) {
    return this.transition(organizacionId, actorUsuarioId, EstadoSuscripcionSaaS.CANCELADA, EventoSuscripcionSaaS.CANCELADA, undefined, undefined, motivo);
  }

  async renew(organizacionId: string, actorUsuarioId: string, finPeriodo: Date, planId?: string, motivo?: string) {
    const normalizedFinPeriodo = normalizeCommercialDate(finPeriodo);
    if (!normalizedFinPeriodo || normalizedFinPeriodo.getTime() <= Date.now()) {
      throw new BadRequestException('La fecha de renovación debe ser futura');
    }
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrganization(tx, organizacionId);
      const current = await tx.suscripcionSaaS.findUnique({ where: { organizacionId }, include: { plan: true } });
      if (!current) throw new NotFoundException('La organización no tiene una suscripción comercial');
      if (current.estado === EstadoSuscripcionSaaS.CANCELADA) throw new ConflictException('Una suscripción cancelada debe activarse antes de renovarse');
      if (current.estado === EstadoSuscripcionSaaS.TRIAL) throw new ConflictException('La demo debe convertirse en cliente activo antes de renovarse');
      const plan = await this.findPlan(tx, planId || current.planId);
      if (current.estado === EstadoSuscripcionSaaS.ACTIVA && current.finPeriodo && commercialDateCompare(normalizedFinPeriodo, current.finPeriodo) < 0) {
        throw new ConflictException('La nueva fecha no puede acortar el período vigente');
      }
      if (current.estado === EstadoSuscripcionSaaS.ACTIVA && sameCommercialDate(current.finPeriodo, normalizedFinPeriodo) && current.planId === plan.id) {
        await this.audit(tx, current, EventoSuscripcionSaaS.OPERACION_IDEMPOTENTE, actorUsuarioId, { estadoNuevo: EstadoSuscripcionSaaS.ACTIVA, planNuevoId: plan.id, motivo: motivo || 'Renovación ya aplicada' });
        return this.toStatus({ ...current, plan });
      }
      const subscription = await tx.suscripcionSaaS.update({
        where: { organizacionId },
        data: { estado: EstadoSuscripcionSaaS.ACTIVA, planId: plan.id, finPeriodo: normalizedFinPeriodo, suspendidaEn: null, canceladaEn: null, motivo: motivo || null },
        include: { plan: true },
      });
      await this.audit(tx, current, EventoSuscripcionSaaS.RENOVADA, actorUsuarioId, { estadoNuevo: EstadoSuscripcionSaaS.ACTIVA, planNuevoId: plan.id, motivo });
      return this.toStatus(subscription);
    });
  }

  private async transition(
    organizacionId: string,
    actorUsuarioId: string,
    state: EstadoSuscripcionSaaS,
    event: EventoSuscripcionSaaS,
    planId?: string,
    finPeriodo?: Date,
    motivo?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockOrganization(tx, organizacionId);
      const current = await tx.suscripcionSaaS.findUnique({ where: { organizacionId }, include: { plan: true } });
      if (!current) throw new NotFoundException('La organización no tiene una suscripción comercial');
      const allowed: Record<EstadoSuscripcionSaaS, EstadoSuscripcionSaaS[]> = {
        [EstadoSuscripcionSaaS.TRIAL]: [EstadoSuscripcionSaaS.ACTIVA, EstadoSuscripcionSaaS.SUSPENDIDA, EstadoSuscripcionSaaS.CANCELADA],
        [EstadoSuscripcionSaaS.ACTIVA]: [EstadoSuscripcionSaaS.ACTIVA, EstadoSuscripcionSaaS.SUSPENDIDA, EstadoSuscripcionSaaS.CANCELADA],
        [EstadoSuscripcionSaaS.SUSPENDIDA]: [EstadoSuscripcionSaaS.ACTIVA, EstadoSuscripcionSaaS.CANCELADA],
        [EstadoSuscripcionSaaS.VENCIDA]: [EstadoSuscripcionSaaS.ACTIVA, EstadoSuscripcionSaaS.CANCELADA],
        [EstadoSuscripcionSaaS.CANCELADA]: [EstadoSuscripcionSaaS.ACTIVA],
      };
      if (!allowed[current.estado].includes(state)) {
        throw new ConflictException(`Transición comercial no permitida: ${current.estado} → ${state}`);
      }
      const plan = await this.findPlan(tx, planId || current.planId);
      const normalizedFinPeriodo = normalizeCommercialDate(finPeriodo);
      if (state === EstadoSuscripcionSaaS.ACTIVA && normalizedFinPeriodo && normalizedFinPeriodo.getTime() <= Date.now()) {
        throw new BadRequestException('La fecha de vencimiento debe ser futura');
      }
      if (current.estado === state && current.planId === plan.id && (state !== EstadoSuscripcionSaaS.ACTIVA || sameCommercialDate(current.finPeriodo, normalizedFinPeriodo))) {
        await this.audit(tx, current, EventoSuscripcionSaaS.OPERACION_IDEMPOTENTE, actorUsuarioId, { estadoNuevo: state, planNuevoId: plan.id, motivo: motivo || 'Operación ya aplicada' });
        return this.toStatus(current);
      }
      const subscription = await tx.suscripcionSaaS.update({
        where: { organizacionId },
        data: {
          estado: state,
          planId: plan.id,
          finPeriodo: state === EstadoSuscripcionSaaS.ACTIVA ? normalizedFinPeriodo ?? null : current.finPeriodo,
          suspendidaEn: state === EstadoSuscripcionSaaS.SUSPENDIDA ? new Date() : null,
          canceladaEn: state === EstadoSuscripcionSaaS.CANCELADA ? new Date() : null,
          motivo: motivo || null,
        },
        include: { plan: true },
      });
      const auditEvent = current.estado !== EstadoSuscripcionSaaS.ACTIVA && state === EstadoSuscripcionSaaS.ACTIVA
        ? EventoSuscripcionSaaS.REACTIVADA
        : current.estado === state && current.planId !== plan.id
          ? EventoSuscripcionSaaS.PLAN_CAMBIADO
          : event;
      await this.audit(tx, current, auditEvent, actorUsuarioId, { estadoNuevo: state, planNuevoId: plan.id, motivo });
      return this.toStatus(subscription);
    });
  }

  async listAudit(organizacionId: string) {
    return this.prisma.auditoriaSuscripcionSaaS.findMany({
      where: { organizacionId },
      orderBy: { creadoEn: 'desc' },
      take: 100,
    });
  }

  async assertCapacityInTransaction(tx: TransactionClient, organizacionId: string, resource: 'usuarios' | 'empresas') {
    // Bloqueo transaccional por organización: dos altas concurrentes no pueden
    // observar el mismo cupo libre y superarlo simultáneamente.
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${organizacionId}, 0))`);
    const subscription = await tx.suscripcionSaaS.findUnique({ where: { organizacionId }, include: { plan: true } });
    if (!subscription) throw new ForbiddenException('La organización no tiene una suscripción comercial');
    const state = this.effectiveState(subscription);
    const blockedStates: EstadoSuscripcionSaaS[] = [
      EstadoSuscripcionSaaS.SUSPENDIDA,
      EstadoSuscripcionSaaS.VENCIDA,
      EstadoSuscripcionSaaS.CANCELADA,
    ];
    if (blockedStates.includes(state) || !subscription.plan.activo) {
      throw new ForbiddenException('La cuenta comercial no permite nuevas altas');
    }
    const count = resource === 'usuarios'
      ? await tx.organizacionMiembro.count({ where: { organizacionId, activa: true } })
      : await tx.organizacionEmpresa.count({ where: { organizacionId, estado: EstadoRelacionEmpresa.ACTIVA } });
    const limit = resource === 'usuarios' ? subscription.plan.maxUsuarios : subscription.plan.maxEmpresas;
    if (count >= limit) throw new ConflictException(`El plan alcanzó el límite de ${resource}: ${limit}`);
  }
}

