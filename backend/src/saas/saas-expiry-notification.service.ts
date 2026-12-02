import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import {
  EstadoNotificacionSuscripcionSaaS,
  EstadoSuscripcionSaaS,
  EventoSuscripcionSaaS,
  Prisma,
  Rol,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SmtpEmailService } from '../notifications/smtp-email.service';

const DAY_MS = 24 * 60 * 60 * 1000;

type Candidate = {
  id: string;
  organizacionId: string;
  estado: EstadoSuscripcionSaaS;
  pruebaFinalizaEn: Date | null;
  finPeriodo: Date | null;
  plan: { nombre: string };
  organizacion: {
    id: string;
    nombre: string;
    emailContacto: string | null;
    miembros: Array<{ usuario: { email: string; nombre: string } }>;
  };
};

@Injectable()
export class SaasExpiryNotificationService {
  private readonly logger = new Logger(SaasExpiryNotificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly smtp: SmtpEmailService,
  ) {}

  @Cron('0 * * * *')
  async handleScheduledNotifications() {
    if (!this.isEnabled()) return { processed: 0, skipped: true };
    return this.dispatchDueNotifications();
  }

  async dispatchDueNotifications(now = new Date()) {
    const thresholds = this.notificationDays();
    const subscriptions = await this.prisma.suscripcionSaaS.findMany({
      where: {
        OR: [
          { estado: EstadoSuscripcionSaaS.TRIAL, pruebaFinalizaEn: { not: null } },
          { estado: EstadoSuscripcionSaaS.ACTIVA, finPeriodo: { not: null } },
        ],
      },
      include: {
        plan: { select: { nombre: true } },
        organizacion: {
          select: {
            id: true,
            nombre: true,
            emailContacto: true,
            miembros: {
              where: { activa: true, usuario: { activo: true, rol: Rol.ADMIN_EMPRESA } },
              select: { usuario: { select: { email: true, nombre: true } } },
            },
          },
        },
      },
    });

    let processed = 0;
    for (const subscription of subscriptions as Candidate[]) {
      const expiry = subscription.estado === EstadoSuscripcionSaaS.TRIAL
        ? subscription.pruebaFinalizaEn
        : subscription.finPeriodo;
      if (!expiry) continue;
      const kind = subscription.estado === EstadoSuscripcionSaaS.TRIAL ? 'TRIAL' : 'SUSCRIPCION';
      for (const days of thresholds) {
        const target = new Date(expiry.getTime() - days * DAY_MS);
        if (now.getTime() < target.getTime()) continue;
        const reservation = await this.reserve(subscription, kind, target, days, now);
        if (!reservation) continue;
        processed += 1;
        await this.deliver(subscription, reservation.id, kind, expiry, days);
      }
    }
    return { processed, skipped: false };
  }

  private isEnabled() {
    return this.config.get<string>('SAAS_EXPIRY_NOTIFICATIONS_ENABLED') !== 'false';
  }

  private notificationDays() {
    const raw = this.config.get<string>('SAAS_EXPIRY_NOTIFICATION_DAYS') || '7,3,1';
    return [...new Set(raw.split(',').map((value) => Number(value.trim())).filter((value) => Number.isInteger(value) && value >= 0 && value <= 365))]
      .sort((a, b) => b - a);
  }

  private recipients(subscription: Candidate) {
    return [...new Set([
      subscription.organizacion.emailContacto,
      ...subscription.organizacion.miembros.map(({ usuario }) => usuario.email),
    ].filter((email): email is string => !!email && email.includes('@')))].sort();
  }

  private async reserve(subscription: Candidate, kind: string, target: Date, days: number, now: Date) {
    const recipients = this.recipients(subscription);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${subscription.organizacionId}, 0))`);
        const existing = await tx.notificacionSuscripcionSaaS.findUnique({
          where: { suscripcionId_tipo_fechaObjetivo: { suscripcionId: subscription.id, tipo: kind, fechaObjetivo: target } },
        });
        if (existing) return null;
        return tx.notificacionSuscripcionSaaS.create({
          data: {
            id: randomUUID(),
            suscripcionId: subscription.id,
            organizacionId: subscription.organizacionId,
            tipo: kind,
            fechaObjetivo: target,
            diasAnticipacion: days,
            destinatarios: recipients.join(','),
            estado: EstadoNotificacionSuscripcionSaaS.PENDIENTE,
            creadoEn: now,
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return null;
      throw error;
    }
  }

  private async deliver(subscription: Candidate, notificationId: string, kind: string, expiry: Date, days: number) {
    const recipients = this.recipients(subscription);
    try {
      if (!recipients.length) throw new Error('La organización no tiene destinatarios comerciales');
      const date = new Intl.DateTimeFormat('es-AR', { dateStyle: 'long', timeZone: 'UTC' }).format(expiry);
      const period = kind === 'TRIAL' ? 'período de prueba' : 'suscripción';
      const remaining = days === 0 ? 'hoy' : `en ${days} días`;
      const subject = `SEH: vencimiento de ${period} ${remaining}`;
      const text = `La ${period} de ${subscription.organizacion.nombre} vence el ${date}. Ingresá al panel de administración para revisar la renovación.`;
      const html = `<p>La ${period} de <strong>${this.escape(subscription.organizacion.nombre)}</strong> vence el <strong>${date}</strong>.</p><p>Ingresá al panel de administración para revisar la renovación.</p>`;
      const sent = await this.smtp.send({ to: recipients, subject, text, html });
      if (!sent) throw new Error('SMTP no disponible');
      await this.prisma.$transaction(async (tx) => {
        await tx.notificacionSuscripcionSaaS.update({ where: { id: notificationId, estado: EstadoNotificacionSuscripcionSaaS.PENDIENTE }, data: { estado: EstadoNotificacionSuscripcionSaaS.ENVIADA, enviadoEn: new Date() } });
        await tx.auditoriaSuscripcionSaaS.create({
          data: {
            id: randomUUID(), suscripcionId: subscription.id, organizacionId: subscription.organizacionId,
            evento: EventoSuscripcionSaaS.NOTIFICACION_VENCIMIENTO_ENVIADA,
            motivo: `Notificación de vencimiento enviada (${days} días; ${kind})`,
            metadata: { notificationId, destinatarios: recipients, fechaVencimiento: expiry.toISOString() },
          },
        });
      });
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : 'Error de notificación';
      this.logger.warn(`No se pudo enviar una notificación de vencimiento para ${subscription.organizacionId}`);
      await this.prisma.$transaction(async (tx) => {
        await tx.notificacionSuscripcionSaaS.update({ where: { id: notificationId, estado: EstadoNotificacionSuscripcionSaaS.PENDIENTE }, data: { estado: EstadoNotificacionSuscripcionSaaS.ERROR, ultimoError: message } });
        await tx.auditoriaSuscripcionSaaS.create({
          data: {
            id: randomUUID(), suscripcionId: subscription.id, organizacionId: subscription.organizacionId,
            evento: EventoSuscripcionSaaS.NOTIFICACION_VENCIMIENTO_ERROR,
            motivo: 'Falló el envío de una notificación de vencimiento',
            metadata: { notificationId, error: message },
          },
        });
      });
    }
  }

  private escape(value: string) {
    return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] || character));
  }
}
