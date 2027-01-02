import type { EstadoInspeccion } from '../types';

export function createIdempotencyKeyFactory(
  prefix = 'mobile',
  now: () => number = Date.now,
  random: () => number = Math.random,
) {
  const key = `${prefix}-${now()}-${random().toString(36).slice(2)}`;
  return () => key;
}

export function hasRequiredEstablishment(establishmentId?: string | null): establishmentId is string {
  return typeof establishmentId === 'string' && establishmentId.trim().length > 0;
}

export function canStartInspection(state: EstadoInspeccion) {
  return state === 'PENDIENTE';
}

export async function startInspectionIfPending<T>(state: EstadoInspeccion, start: () => Promise<T>) {
  if (!canStartInspection(state)) {
    throw new Error('Sólo se pueden iniciar inspecciones pendientes');
  }
  return start();
}

export function serializeScheduledDate(value: Date) {
  return value.toISOString();
}

export function formatScheduledDate(value?: string | Date | null) {
  if (!value) return 'Sin fecha programada';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return 'Fecha inválida';
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23',
  }).format(date);
}
