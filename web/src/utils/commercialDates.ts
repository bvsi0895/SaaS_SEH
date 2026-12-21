export function formatCommercialDate(value: string | null | undefined, dateStyle: 'long' | 'medium' = 'medium') {
  if (!value) return 'Sin fecha';
  return new Intl.DateTimeFormat('es-AR', { dateStyle, timeZone: 'UTC' }).format(new Date(value));
}

export function formatAdministrativeTimestamp(value: string | null | undefined) {
  if (!value) return 'Sin fecha';
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date(value));
}

export function commercialDateKey(value: string | null | undefined) {
  return value ? new Date(value).toISOString().slice(0, 10) : null;
}

export function isCommercialDateTodayOrFuture(value: string | null | undefined) {
  const key = commercialDateKey(value);
  return !!key && key >= new Date().toISOString().slice(0, 10);
}

export function compareCommercialDates(left: string, right: string) {
  return commercialDateKey(left)!.localeCompare(commercialDateKey(right)!);
}
