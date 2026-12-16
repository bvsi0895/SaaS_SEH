import { BadRequestException } from '@nestjs/common';
import { ParseOrganizationIdPipe } from './organization-id.pipe';

describe('ParseOrganizationIdPipe', () => {
  const pipe = new ParseOrganizationIdPipe();

  it.each([
    '550e8400-e29b-41d4-a716-446655440000',
    'lombardi-y-asociados',
    'consultora_legacy_01',
    '7',
  ])('accepts existing UUID and legacy organization ID: %s', (value) => {
    expect(pipe.transform(value)).toBe(value);
  });

  it.each([
    '',
    ' contains spaces ',
    '../other-organization',
    'organization/other',
    '-starts-with-punctuation',
    `${'a'.repeat(256)}`,
  ])('rejects invalid organization ID: %s', (value) => {
    expect(() => pipe.transform(value)).toThrow(BadRequestException);
  });
});
