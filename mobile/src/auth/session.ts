import * as SecureStore from 'expo-secure-store';

export const SESSION_KEYS = {
  accessToken: 'accessToken',
  refreshToken: 'refreshToken',
  activeContextId: 'activeOrganizacionEmpresaId',
} as const;

let sessionGeneration = 0;
let contextGeneration = 0;
let mutationQueue: Promise<void> = Promise.resolve();

export function getSessionGeneration() {
  return sessionGeneration;
}

export function getContextGeneration() {
  return contextGeneration;
}

export function beginSessionTransition() {
  sessionGeneration += 1;
  contextGeneration += 1;
  return sessionGeneration;
}

function enqueueMutation<T>(mutation: () => Promise<T>) {
  const next = mutationQueue.then(mutation, mutation);
  mutationQueue = next.then(() => undefined, () => undefined);
  return next;
}

export function waitForSessionMutations() {
  return mutationQueue;
}

export async function clearStoredSession() {
  const generation = beginSessionTransition();
  await enqueueMutation(async () => {
    await Promise.all([
      SecureStore.deleteItemAsync(SESSION_KEYS.accessToken),
      SecureStore.deleteItemAsync(SESSION_KEYS.refreshToken),
      SecureStore.deleteItemAsync(SESSION_KEYS.activeContextId),
    ]);
  });
  return generation;
}

export function persistSessionTokens(
  tokens: { accessToken: string; refreshToken: string },
  expectedGeneration: number,
) {
  return enqueueMutation(async () => {
    if (sessionGeneration !== expectedGeneration) return false;
    await SecureStore.setItemAsync(SESSION_KEYS.accessToken, tokens.accessToken);
    await SecureStore.setItemAsync(SESSION_KEYS.refreshToken, tokens.refreshToken);
    return true;
  });
}

export function persistRefreshedTokens(
  tokens: { accessToken: string; refreshToken: string },
  expectedGeneration: number,
  expectedRefreshToken: string,
) {
  return enqueueMutation(async () => {
    if (sessionGeneration !== expectedGeneration) return false;
    const currentRefreshToken = await SecureStore.getItemAsync(SESSION_KEYS.refreshToken);
    if (currentRefreshToken !== expectedRefreshToken) return false;
    await SecureStore.setItemAsync(SESSION_KEYS.accessToken, tokens.accessToken);
    await SecureStore.setItemAsync(SESSION_KEYS.refreshToken, tokens.refreshToken);
    return true;
  });
}

export function persistActiveContext(contextId: string | null) {
  contextGeneration += 1;
  const expectedContextGeneration = contextGeneration;
  return enqueueMutation(async () => {
    if (contextGeneration !== expectedContextGeneration) return false;
    if (contextId) await SecureStore.setItemAsync(SESSION_KEYS.activeContextId, contextId);
    else await SecureStore.deleteItemAsync(SESSION_KEYS.activeContextId);
    return true;
  });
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
