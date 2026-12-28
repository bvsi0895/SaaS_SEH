export type LocationCoordinates = {
  latitude: number;
  longitude: number;
};

const legacyGpsSuffix = /\s*\(GPS:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\)\s*$/i;

/**
 * Reads coordinates from the legacy display suffix without mutating the source value.
 */
export function getLegacyLocationCoordinates(value?: string | null): LocationCoordinates | null {
  const match = value?.match(legacyGpsSuffix);
  if (!match) return null;

  return {
    latitude: Number(match[1]),
    longitude: Number(match[2]),
  };
}

/**
 * Hides legacy GPS coordinates from the UI while preserving the original value in API state.
 */
export function getDisplayedLocation(value?: string | null): string {
  return value?.replace(legacyGpsSuffix, '').trim() || '-';
}
