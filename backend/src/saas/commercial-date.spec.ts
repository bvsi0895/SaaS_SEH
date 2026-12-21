import { BadRequestException } from '@nestjs/common';
import { commercialDateCompare, commercialDaysRemaining, normalizeCommercialDate, parseCommercialDate, sameCommercialDate } from './commercial-date';

describe('commercial dates', () => {
  const originalTimezone = process.env.TZ;

  afterEach(() => {
    if (originalTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimezone;
  });

  it.each(['America/Argentina/Buenos_Aires', 'UTC'])('keeps the selected date in %s', (timezone) => {
    process.env.TZ = timezone;
    const parsed = parseCommercialDate('2027-01-31');

    expect(parsed?.toISOString()).toBe('2027-01-31T12:00:00.000Z');
    expect(parsed?.toLocaleDateString('en-CA', { timeZone: timezone })).toBe('2027-01-31');
  });

  it('rejects invalid calendar dates instead of rolling them into the next month', () => {
    expect(() => parseCommercialDate('2027-02-29')).toThrow(BadRequestException);
    expect(() => parseCommercialDate('31/01/2027')).toThrow(BadRequestException);
  });

  it('normalizes direct service calls without changing their UTC calendar date', () => {
    expect(normalizeCommercialDate(new Date('2027-01-31T00:00:00.000Z'))?.toISOString()).toBe('2027-01-31T12:00:00.000Z');
    expect(sameCommercialDate(new Date('2027-01-31T00:00:00.000Z'), new Date('2027-01-31T12:00:00.000Z'))).toBe(true);
    expect(commercialDateCompare(new Date('2027-01-30T12:00:00.000Z'), new Date('2027-01-31T12:00:00.000Z'))).toBe(-1);
  });

  it('calculates remaining days by commercial calendar date, not time of day', () => {
    const now = new Date('2026-12-21T00:35:00.000Z');
    expect(commercialDaysRemaining(new Date('2027-01-20T12:00:00.000Z'), now)).toBe(30);
    expect(commercialDaysRemaining(new Date('2026-12-21T23:59:00.000Z'), now)).toBe(0);
  });
});
