export type LocationCoordinates = {
  latitude: number;
  longitude: number;
};

export type LocationVerificationStatus =
  | 'NO_REGISTRADA'
  | 'PENDIENTE'
  | 'VERIFICADA'
  | 'NO_DISPONIBLE'
  | 'FUERA_DE_PERIMETRO'
  | null
  | undefined;

export function getLocationVerificationLabel(
  status: LocationVerificationStatus,
  perimeterConfigured: boolean,
  hasCoordinates: boolean,
) {
  if (!hasCoordinates || status === 'NO_DISPONIBLE') return 'No disponible';
  if (status === 'VERIFICADA') return 'Ubicación verificada';
  if (status === 'FUERA_DE_PERIMETRO') return 'Fuera del perímetro';
  if (!perimeterConfigured) return 'Sin verificar · sin perímetro configurado';
  return 'Sin verificar';
}

export function getLocationVerificationColor(status: LocationVerificationStatus) {
  if (status === 'VERIFICADA') return 'success' as const;
  if (status === 'FUERA_DE_PERIMETRO' || status === 'NO_DISPONIBLE') return 'error' as const;
  return 'warning' as const;
}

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
