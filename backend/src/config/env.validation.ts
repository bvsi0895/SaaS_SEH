function requiredProductionKeys(config: Record<string, unknown>) {
  const required = ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'CORS_ORIGIN', 'PUBLIC_WEB_URL', 'SMTP_HOST', 'SMTP_FROM'];
  return required.filter((key) => typeof config[key] !== 'string' || !(config[key] as string).trim());
}

function positiveInteger(config: Record<string, unknown>, key: string, fallback: number, minimum = 1) {
  const raw = config[key] ?? fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < minimum) throw new Error(`${key} debe ser un entero mayor o igual a ${minimum}`);
  return value;
}

function validateNotificationConfig(config: Record<string, unknown>) {
  const enabled = config.SAAS_EXPIRY_NOTIFICATIONS_ENABLED;
  if (enabled !== undefined && enabled !== 'true' && enabled !== 'false') {
    throw new Error('SAAS_EXPIRY_NOTIFICATIONS_ENABLED debe ser true o false');
  }
  const raw = String(config.SAAS_EXPIRY_NOTIFICATION_DAYS || '7,3,1');
  const values = raw.split(',').map((value) => Number(value.trim()));
  if (!values.length || values.some((value) => !Number.isInteger(value) || value < 0 || value > 365)) {
    throw new Error('SAAS_EXPIRY_NOTIFICATION_DAYS debe contener días enteros entre 0 y 365');
  }
}

/** Valida nombres y formas, nunca imprime valores de secretos. */
export function validateEnvironment(config: Record<string, unknown>) {
  const nodeEnv = String(config.NODE_ENV || 'development');
  if (nodeEnv === 'production') {
    const missing = requiredProductionKeys(config);
    if (missing.length) throw new Error(`Configuración de producción incompleta: ${missing.join(', ')}`);
    let publicUrl: URL;
    try {
      publicUrl = new URL(String(config.PUBLIC_WEB_URL));
    } catch {
      throw new Error('PUBLIC_WEB_URL debe ser una URL absoluta válida');
    }
    if (publicUrl.protocol !== 'https:') throw new Error('PUBLIC_WEB_URL debe usar HTTPS en producción');
  }

  const smtpUser = String(config.SMTP_USER || '').trim();
  const smtpPassword = String(config.SMTP_PASSWORD || '').trim();
  if ((smtpUser && !smtpPassword) || (!smtpUser && smtpPassword)) {
    throw new Error('SMTP_USER y SMTP_PASSWORD deben configurarse juntos');
  }

  const smtpPort = Number(config.SMTP_PORT || 587);
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) throw new Error('SMTP_PORT debe estar entre 1 y 65535');
  positiveInteger(config, 'EMAIL_VERIFICATION_TTL_MINUTES', 60);
  positiveInteger(config, 'EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS', 60);
  positiveInteger(config, 'PASSWORD_RESET_TTL_MINUTES', 60);
  positiveInteger(config, 'PASSWORD_RESET_RESEND_COOLDOWN_SECONDS', 60, 10);
  positiveInteger(config, 'SAAS_TRIAL_DAYS', 15);
  positiveInteger(config, 'RATE_LIMIT_TTL', 60);
  positiveInteger(config, 'RATE_LIMIT_MAX', 100);
  validateNotificationConfig(config);
  const trustProxyHops = Number(config.TRUST_PROXY_HOPS ?? (nodeEnv === 'production' ? 2 : 0));
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
    throw new Error('TRUST_PROXY_HOPS debe ser un entero entre 0 y 5');
  }
  return config;
}
