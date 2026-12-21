import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface SmtpEmailMessage {
  to: string | string[];
  subject: string;
  text: string;
  html: string;
}

@Injectable()
export class SmtpEmailService {
  private readonly logger = new Logger(SmtpEmailService.name);

  constructor(private readonly config: ConfigService) {}

  async send(message: SmtpEmailMessage): Promise<boolean> {
    const host = this.config.get<string>('SMTP_HOST');
    if (!host) {
      if (this.config.get<string>('NODE_ENV') === 'production') {
        throw new Error('SMTP_HOST es obligatorio en producción');
      }
      this.logger.warn('SMTP no configurado; se omitió un correo en entorno no productivo');
      return false;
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
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return true;
  }
}
