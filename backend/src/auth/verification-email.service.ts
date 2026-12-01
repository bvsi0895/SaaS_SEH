import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class VerificationEmailService {
  private readonly logger = new Logger(VerificationEmailService.name);

  constructor(private readonly config: ConfigService) {}

  private escapeHtml(value: string) {
    return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] || character));
  }

  async sendVerification(email: string, nombre: string, rawToken: string): Promise<void> {
    const host = this.config.get<string>('SMTP_HOST');
    const webUrl = this.config.get<string>('PUBLIC_WEB_URL') || 'http://localhost:5173';
    const verificationUrl = new URL('/verificar-correo', webUrl);
    verificationUrl.searchParams.set('token', rawToken);
    const safeName = this.escapeHtml(nombre);

    if (!host) {
      if (this.config.get<string>('NODE_ENV') === 'production') {
        throw new Error('SMTP_HOST es obligatorio en producción');
      }
      this.logger.warn(`SMTP no configurado; verificación omitida para ${email} en entorno no productivo`);
      return;
    }

    const transporter = nodemailer.createTransport({
      host,
      port: Number(this.config.get<string>('SMTP_PORT') || 587),
      secure: this.config.get<string>('SMTP_SECURE') === 'true',
      auth: this.config.get<string>('SMTP_USER')
        ? { user: this.config.get<string>('SMTP_USER'), pass: this.config.get<string>('SMTP_PASSWORD') }
        : undefined,
    });

    await transporter.sendMail({
      from: this.config.get<string>('SMTP_FROM') || 'SEH <no-reply@seh.local>',
      to: email,
      subject: 'Verificá tu correo para comenzar tu demo de SEH',
      text: `Hola ${nombre},\n\nConfirmá tu correo para activar tu cuenta de consultora: ${verificationUrl.toString()}\n\nEl enlace vence en ${this.config.get<string>('EMAIL_VERIFICATION_TTL_MINUTES') || '60'} minutos y sólo puede utilizarse una vez.`,
      html: `<p>Hola ${safeName},</p><p>Confirmá tu correo para activar tu cuenta de consultora:</p><p><a href="${verificationUrl.toString()}">Verificar correo</a></p><p>El enlace vence en ${this.config.get<string>('EMAIL_VERIFICATION_TTL_MINUTES') || '60'} minutos y sólo puede utilizarse una vez.</p>`,
    });
  }
}
