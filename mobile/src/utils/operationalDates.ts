export const OPERATIONAL_TIME_ZONE = 'America/Argentina/Buenos_Aires';

const dateTimeFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: OPERATIONAL_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const dateFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: OPERATIONAL_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function formatOperationalDateTime(value?: string | Date | null) {
  return value ? dateTimeFormatter.format(new Date(value)) : '-';
}

export function formatOperationalDate(value?: string | Date | null) {
  return value ? dateFormatter.format(new Date(value)) : '-';
}
