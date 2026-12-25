import * as SecureStore from 'expo-secure-store';

export const SESSION_KEYS = {
  accessToken: 'accessToken',
  refreshToken: 'refreshToken',
  activeContextId: 'activeOrganizacionEmpresaId',
} as const;

export async function clearStoredSession() {
  await Promise.all([
    SecureStore.deleteItemAsync(SESSION_KEYS.accessToken),
    SecureStore.deleteItemAsync(SESSION_KEYS.refreshToken),
    SecureStore.deleteItemAsync(SESSION_KEYS.activeContextId),
  ]);
}

type SessionListener = () => void;
const expiredListeners = new Set<SessionListener>();

export function onSessionExpired(listener: SessionListener) {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}

export function notifySessionExpired() {
  expiredListeners.forEach((listener) => listener());
}
