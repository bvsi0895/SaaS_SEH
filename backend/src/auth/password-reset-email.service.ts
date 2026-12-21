import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SmtpEmailService } from '../notifications/smtp-email.service';

@Injectable()
export class PasswordResetEmailService {
  constructor(
    private readonly config: ConfigService,
    private readonly smtp: SmtpEmailService,
  ) {}

  private escapeHtml(value: string) {
    return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character] || character));
  }

  async sendReset(email: string, nombre: string, rawToken: string): Promise<boolean> {
    const resetUrl = new URL('/restablecer-contrasena', this.config.get<string>('PUBLIC_WEB_URL') || 'http://localhost:5173');
    resetUrl.searchParams.set('token', rawToken);
    const ttl = this.config.get<string>('PASSWORD_RESET_TTL_MINUTES') || '60';
    const safeName = this.escapeHtml(nombre);
    return this.smtp.send({
      to: email,
      subject: 'SEH: recuperá el acceso a tu cuenta',
      text: `Hola ${nombre},\n\nPodés establecer una nueva contraseña desde este enlace: ${resetUrl.toString()}\n\nEl enlace vence en ${ttl} minutos y sólo puede utilizarse una vez. Si no solicitaste este cambio, podés ignorar este mensaje.`,
      html: `<p>Hola ${safeName},</p><p>Podés establecer una nueva contraseña desde este enlace:</p><p><a href="${resetUrl.toString()}">Restablecer contraseña</a></p><p>El enlace vence en ${ttl} minutos y sólo puede utilizarse una vez. Si no solicitaste este cambio, podés ignorar este mensaje.</p>`,
    });
  }
}
