import { validateEnvironment } from './env.validation';

describe('validateEnvironment', () => {
  it('requires production SMTP and public URL without exposing values', () => {
    expect(() => validateEnvironment({ NODE_ENV: 'production', JWT_SECRET: 'secret-value' })).toThrow(/PUBLIC_WEB_URL/);
    try {
      validateEnvironment({ NODE_ENV: 'production', JWT_SECRET: 'secret-value' });
    } catch (error) {
      expect(String(error)).not.toContain('secret-value');
    }
  });

  it('accepts a complete production shape and validates proxy hops', () => {
    expect(validateEnvironment({
      NODE_ENV: 'production', JWT_SECRET: 'secret', JWT_REFRESH_SECRET: 'refresh', CORS_ORIGIN: 'https://demo.example.com',
      PUBLIC_WEB_URL: 'https://demo.example.com', SMTP_HOST: 'smtp.example.com', SMTP_FROM: 'SEH <no-reply@example.com>',
      SMTP_USER: 'mailer', SMTP_PASSWORD: 'password', TRUST_PROXY_HOPS: '2',
    })).toBeTruthy();
  });

  it('rejects invalid rate and SMTP values', () => {
    expect(() => validateEnvironment({ RATE_LIMIT_TTL: '0' })).toThrow(/RATE_LIMIT_TTL/);
    expect(() => validateEnvironment({ SMTP_PORT: '70000' })).toThrow(/SMTP_PORT/);
    expect(() => validateEnvironment({ SMTP_USER: 'mailer', SMTP_PASSWORD: '' })).toThrow(/SMTP_USER/);
    expect(() => validateEnvironment({ SAAS_TRIAL_DAYS: '0' })).toThrow(/SAAS_TRIAL_DAYS/);
    expect(() => validateEnvironment({ PASSWORD_RESET_TTL_MINUTES: '0' })).toThrow(/PASSWORD_RESET_TTL_MINUTES/);
    expect(() => validateEnvironment({ PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: '5' })).toThrow(/PASSWORD_RESET_RESEND_COOLDOWN_SECONDS/);
    expect(() => validateEnvironment({ SAAS_EXPIRY_NOTIFICATION_DAYS: '7,invalid' })).toThrow(/SAAS_EXPIRY_NOTIFICATION_DAYS/);
    expect(() => validateEnvironment({ SAAS_EXPIRY_NOTIFICATIONS_ENABLED: 'yes' })).toThrow(/SAAS_EXPIRY_NOTIFICATIONS_ENABLED/);
  });
});
