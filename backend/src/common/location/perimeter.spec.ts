import { isWithinPerimeter } from './perimeter';

describe('perimeter verification', () => {
  it('returns null when the establishment has no configured perimeter', () => {
    expect(isWithinPerimeter(-34.6, -58.4)).toBeNull();
  });

  it('accepts a GPS point inside and rejects one outside the configured radius', () => {
    expect(isWithinPerimeter(-34.6037, -58.3816, -34.6037, -58.3816, 100, 5)).toBe(true);
    expect(isWithinPerimeter(-34.6037, -58.3816, -34.60, -58.38, 100, 5)).toBe(false);
  });

  it('never assumes missing or zero precision is exact', () => {
    for (const precision of [undefined, null, 0, -1, NaN, Infinity]) {
      expect(isWithinPerimeter(-34.6037, -58.3816, -34.6037, -58.3816, 100, precision)).toBeNull();
      expect(isWithinPerimeter(-34.60, -58.38, -34.6037, -58.3816, 100, precision)).toBeNull();
    }
    expect(isWithinPerimeter(-34.6037, -58.3816, -34.6037, -58.3816, 0, 5)).toBeNull();
  });

  it('leaves a boundary decision unverified when GPS precision crosses the perimeter', () => {
    expect(isWithinPerimeter(-34.6037, -58.3816, -34.6037, -58.3816, 10, 20)).toBeNull();
  });
});
