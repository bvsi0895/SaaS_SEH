import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import {
  getContextGeneration,
  getSessionGeneration,
  SESSION_KEYS,
  clearStoredSession,
  notifySessionExpired,
  persistRefreshedTokens,
  waitForSessionMutations,
} from '../auth/session';
import { createAuthenticatedClient } from './authenticatedClient';
import type { SessionSnapshot } from '../auth/refreshCoordinator';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api').replace(/\/$/, '');

async function readSession(): Promise<SessionSnapshot> {
  // Never sample SecureStore in the middle of a serialized login/logout/context write.
  await waitForSessionMutations();
  const [accessToken, refreshToken, contextId] = await Promise.all([
    SecureStore.getItemAsync(SESSION_KEYS.accessToken),
    SecureStore.getItemAsync(SESSION_KEYS.refreshToken),
    SecureStore.getItemAsync(SESSION_KEYS.activeContextId),
  ]);
  return {
    accessToken,
    refreshToken,
    contextId,
    contextGeneration: getContextGeneration(),
    generation: getSessionGeneration(),
  };
}

async function requestRefresh(refreshToken: string) {
  const response = await axios.post(`${API_URL}/auth/refresh`, { refreshToken });
  return response.data as { accessToken: string; refreshToken: string };
}

export const apiClient = createAuthenticatedClient({
  client: axios.create({
    baseURL: API_URL,
    headers: { 'Content-Type': 'application/json' },
    timeout: 30000,
  }),
  readSession,
  refresh: requestRefresh,
  persistRefresh: async (result, snapshot) => persistRefreshedTokens(
    result,
    snapshot.generation,
    snapshot.refreshToken as string,
  ),
  onRefreshFailure: async (snapshot) => {
    const stillCurrent = await readSession();
    if (stillCurrent.generation === snapshot.generation && stillCurrent.refreshToken === snapshot.refreshToken) {
      await clearStoredSession();
      notifySessionExpired();
    }
  },
});

export default apiClient;
