import { BadRequestException } from '@nestjs/common';

const COMMERCIAL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/;
const COMMERCIAL_DATE_HOUR_UTC = 12;

function buildCommercialDate(year: number, month: number, day: number) {
  const value = new Date(Date.UTC(year, month - 1, day, COMMERCIAL_DATE_HOUR_UTC));
  if (value.getUTCFullYear() !== year || value.getUTCMonth() !== month - 1 || value.getUTCDate() !== day) {
    throw new BadRequestException('La fecha comercial no es válida');
  }
  return value;
}

/**
 * Commercial expiries are calendar dates, not instants supplied by a user.
 * Store them at UTC noon so the date remains stable in UTC and Buenos Aires.
 */
export function parseCommercialDate(value: string | undefined) {
  if (!value) return undefined;
  const match = COMMERCIAL_DATE_PATTERN.exec(value);
  if (!match) throw new BadRequestException('La fecha comercial debe tener formato YYYY-MM-DD');
  return buildCommercialDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

/** Normalize service calls that already provide a Date without changing its UTC calendar date. */
export function normalizeCommercialDate(value: Date | undefined) {
  if (!value || Number.isNaN(value.getTime())) {
    if (value) throw new BadRequestException('La fecha comercial no es válida');
    return undefined;
  }
  return buildCommercialDate(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
}

export function commercialDateKey(value: Date | null | undefined) {
  return value ? value.toISOString().slice(0, 10) : null;
}

export function sameCommercialDate(left: Date | null | undefined, right: Date | null | undefined) {
  return commercialDateKey(left) === commercialDateKey(right);
}

export function commercialDateCompare(left: Date, right: Date) {
  return commercialDateKey(left)! < commercialDateKey(right)! ? -1 : commercialDateKey(left)! > commercialDateKey(right)! ? 1 : 0;
}

export function commercialDaysRemaining(value: Date | null | undefined, now = new Date()) {
  const expiryKey = commercialDateKey(value);
  const todayKey = commercialDateKey(now);
  if (!expiryKey || !todayKey) return null;
  const expiryDay = Date.parse(`${expiryKey}T00:00:00.000Z`);
  const today = Date.parse(`${todayKey}T00:00:00.000Z`);
  return Math.max(0, Math.ceil((expiryDay - today) / (24 * 60 * 60 * 1000)));
}
