export const OPERATIONAL_TIME_ZONE = "America/Argentina/Buenos_Aires";

const operationalDateTimeFormatter = new Intl.DateTimeFormat("es-AR", {
  timeZone: OPERATIONAL_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const operationalDateFormatter = new Intl.DateTimeFormat("es-AR", {
  timeZone: OPERATIONAL_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function formatOperationalDateTime(value?: string | Date | null) {
  return value ? operationalDateTimeFormatter.format(new Date(value)) : "-";
}

export function formatOperationalDate(value?: string | Date | null) {
  return value ? operationalDateFormatter.format(new Date(value)) : "-";
}

type CalendarDate = { year: number; month: number; day: number };

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: OPERATIONAL_TIME_ZONE,
  calendar: "gregory",
  numberingSystem: "latn",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function operationalParts(value: Date) {
  return Object.fromEntries(
    partsFormatter.formatToParts(value).map(({ type, value: part }) => [
      type,
      Number(part),
    ]),
  ) as Record<string, number>;
}

function operationalOffsetMs(value: Date) {
  const parts = operationalParts(value);
  const wallClock = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return wallClock - value.getTime();
}

function toOperationalInstant(date: CalendarDate) {
  const wallClock = Date.UTC(date.year, date.month - 1, date.day);
  let instant = wallClock;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    instant = wallClock - operationalOffsetMs(new Date(instant));
  }
  return new Date(instant);
}

function parseCalendarDate(value: string): CalendarDate {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Fecha inválida: ${value}`);
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function nextCalendarDate(date: CalendarDate): CalendarDate {
  const next = new Date(Date.UTC(date.year, date.month - 1, date.day + 1));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

export function operationalDateRange(fechaDesde?: string, fechaHasta?: string) {
  const from = fechaDesde ? toOperationalInstant(parseCalendarDate(fechaDesde)) : undefined;
  const until = fechaHasta
    ? toOperationalInstant(nextCalendarDate(parseCalendarDate(fechaHasta)))
    : undefined;
  return {
    fechaDesde: from?.toISOString(),
    fechaHasta: until ? new Date(until.getTime() - 1).toISOString() : undefined,
  };
}
