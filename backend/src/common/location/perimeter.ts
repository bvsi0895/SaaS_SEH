export function isWithinPerimeter(
  latitude: number,
  longitude: number,
  centerLatitude?: number | null,
  centerLongitude?: number | null,
  radiusMeters?: number | null,
  precisionMeters?: number | null,
) {
  if (centerLatitude == null || centerLongitude == null || radiusMeters == null
    || precisionMeters == null || !Number.isFinite(precisionMeters) || precisionMeters <= 0
    || !Number.isFinite(radiusMeters) || radiusMeters <= 0
    || !Number.isFinite(latitude) || Math.abs(latitude) > 90
    || !Number.isFinite(longitude) || Math.abs(longitude) > 180
    || !Number.isFinite(centerLatitude) || Math.abs(centerLatitude) > 90
    || !Number.isFinite(centerLongitude) || Math.abs(centerLongitude) > 180) return null;
  const earthRadius = 6_371_000;
  const toRadians = (value: number) => value * Math.PI / 180;
  const dLat = toRadians(centerLatitude - latitude);
  const dLon = toRadians(centerLongitude - longitude);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(latitude)) * Math.cos(toRadians(centerLatitude)) * Math.sin(dLon / 2) ** 2;
  const clamped = Math.max(0, Math.min(1, a));
  const distance = 2 * earthRadius * Math.atan2(Math.sqrt(clamped), Math.sqrt(1 - clamped));
  if (distance + precisionMeters <= radiusMeters) return true;
  if (distance - precisionMeters > radiusMeters) return false;
  return null;
}
