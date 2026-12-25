import * as Location from 'expo-location';
import type { ActivityLocation } from './actividades';

export async function captureActivityLocation(): Promise<ActivityLocation> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== 'granted') {
    return { excepcion: 'El usuario no autorizó el acceso a la ubicación' };
  }

  try {
    const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return {
      latitud: location.coords.latitude,
      longitud: location.coords.longitude,
      precisionMetros: location.coords.accuracy ?? undefined,
    };
  } catch {
    return { excepcion: 'El dispositivo no pudo obtener una ubicación GPS' };
  }
}
