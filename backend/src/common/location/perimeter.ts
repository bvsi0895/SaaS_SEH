export function isWithinPerimeter(
  latitude: number,
  longitude: number,
  centerLatitude?: number | null,
  centerLongitude?: number | null,
  radiusMeters?: number | null,
  precisionMeters = 0,
) {
  if (centerLatitude == null || centerLongitude == null || radiusMeters == null) return null;
  const earthRadius = 6_371_000;
  const toRadians = (value: number) => value * Math.PI / 180;
  const dLat = toRadians(centerLatitude - latitude);
  const dLon = toRadians(centerLongitude - longitude);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRadians(latitude)) * Math.cos(toRadians(centerLatitude)) * Math.sin(dLon / 2) ** 2;
  const distance = 2 * earthRadius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const precision = Math.max(0, precisionMeters || 0);
  if (precision > 0 && distance - precision <= radiusMeters && distance + precision > radiusMeters) {
    return null;
  }
  return distance + precision <= radiusMeters;
}
