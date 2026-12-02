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

type NotificationWindow = {
  kind: 'TRIAL' | 'SUSCRIPCION';
  expiry: Date;
  days: number;
  target: Date;
};

type ReservedNotification = {
  id: string;
  subscription: Candidate;
  window: NotificationWindow;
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
          { estado: EstadoSuscripcionSaaS.TRIAL, pruebaFinalizaEn: { gt: now } },
          { estado: EstadoSuscripcionSaaS.ACTIVA, finPeriodo: { gt: now } },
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
      const window = this.notificationWindow(subscription, thresholds, now);
      if (!window) continue;
      const reservation = await this.reserve(subscription, thresholds, now);
      if (!reservation) continue;
      processed += 1;
      await this.deliver(reservation.subscription, reservation.id, reservation.window.kind, reservation.window.expiry, reservation.window.days);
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

  private notificationWindow(subscription: Candidate, thresholds: number[], now: Date): NotificationWindow | null {
    if (subscription.estado !== EstadoSuscripcionSaaS.TRIAL && subscription.estado !== EstadoSuscripcionSaaS.ACTIVA) return null;
    const expiry = subscription.estado === EstadoSuscripcionSaaS.TRIAL
      ? subscription.pruebaFinalizaEn
      : subscription.finPeriodo;
    if (!expiry || expiry.getTime() <= now.getTime()) return null;

    const eligible = thresholds.filter((days) => now.getTime() >= expiry.getTime() - days * DAY_MS);
    if (!eligible.length) return null;
    const days = Math.min(...eligible);
    return {
      kind: subscription.estado === EstadoSuscripcionSaaS.TRIAL ? 'TRIAL' : 'SUSCRIPCION',
      expiry,
      days,
      target: new Date(expiry.getTime() - days * DAY_MS),
    };
  }

  private recipients(subscription: Candidate) {
    return [...new Set([
      subscription.organizacion.emailContacto,
      ...subscription.organizacion.miembros.map(({ usuario }) => usuario.email),
    ].filter((email): email is string => !!email && email.includes('@')))].sort();
  }

  private async reserve(subscription: Candidate, thresholds: number[], now: Date): Promise<ReservedNotification | null> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${subscription.organizacionId}, 0))`);

        // The candidate list was read before this transaction acquired the lock.
        // Re-read the subscription so a renewal/conversion/suspension committed
        // meanwhile cannot reserve or deliver a notification for the old period.
        const current = await tx.suscripcionSaaS.findUnique({
          where: { id: subscription.id },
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
        if (!current || current.organizacionId !== subscription.organizacionId) return null;
        const window = this.notificationWindow(current as Candidate, thresholds, now);
        if (!window) return null;

        const recipients = this.recipients(current as Candidate);
        const existing = await tx.notificacionSuscripcionSaaS.findUnique({
          where: { suscripcionId_tipo_fechaObjetivo: { suscripcionId: current.id, tipo: window.kind, fechaObjetivo: window.target } },
        });
        if (existing) return null;
        const notification = await tx.notificacionSuscripcionSaaS.create({
          data: {
            id: randomUUID(),
            suscripcionId: current.id,
            organizacionId: current.organizacionId,
            tipo: window.kind,
            fechaObjetivo: window.target,
            diasAnticipacion: window.days,
            destinatarios: recipients.join(','),
            estado: EstadoNotificacionSuscripcionSaaS.PENDIENTE,
            creadoEn: now,
          },
        });
        return { id: notification.id, subscription: current as Candidate, window };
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
