import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import * as SecureStore from 'expo-secure-store';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/auth';
import type { Usuario, LoginCredentials, ContextoAutorizado } from '../types';
import { syncUserWithContext } from './contextRole';
import {
  beginSessionTransition,
  clearStoredSession,
  getSessionGeneration,
  onSessionExpired,
  persistActiveContext,
  persistSessionTokens,
  SESSION_KEYS,
} from '../auth/session';
import { OperationalAccessError } from '../auth/errors';
import { SessionChangedError } from '../auth/refreshCoordinator';

interface AuthContextType {
  user: Usuario | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: LoginCredentials) => Promise<void>;
  logout: () => Promise<void>;
  contextos: ContextoAutorizado[];
  activeContextId: string | null;
  selectContext: (contextId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Usuario | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [contextos, setContextos] = useState<ContextoAutorizado[]>([]);
  const [activeContextId, setActiveContextId] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const clearOperationalCache = useCallback(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
  }, [queryClient]);

  const loadContexts = useCallback(async (userToSync: Usuario | null = null) => {
    const available = await authApi.getContexts();
    if (!available.length) {
      setContextos([]);
      setActiveContextId(null);
      throw new OperationalAccessError();
    }
    const saved = await SecureStore.getItemAsync(SESSION_KEYS.activeContextId);
    const selected = available.some((context) => context.organizacionEmpresaId === saved)
      ? saved
      : available[0]?.organizacionEmpresaId || null;
    const selectedContext = available.find((context) => context.organizacionEmpresaId === selected);
    setContextos(available);
    setActiveContextId(selected);
    if (userToSync) setUser(syncUserWithContext(userToSync, selectedContext));
    await persistActiveContext(selected);
  }, []);

  const checkAuth = useCallback(async () => {
    const authGeneration = getSessionGeneration();
    let token: string | null = null;
    try {
      token = await SecureStore.getItemAsync(SESSION_KEYS.accessToken);
      if (!token) {
        setIsLoading(false);
        return;
      }

      const userData = await authApi.getProfile();
      await loadContexts(userData);
    } catch {
      const currentToken = await SecureStore.getItemAsync(SESSION_KEYS.accessToken);
      if (getSessionGeneration() !== authGeneration || currentToken !== token) return;
      await clearOperationalCache();
      await clearStoredSession();
      setUser(null);
      setContextos([]);
      setActiveContextId(null);
    } finally {
      setIsLoading(false);
    }
  }, [clearOperationalCache, loadContexts]);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => onSessionExpired(() => {
    setUser(null);
    setContextos([]);
    setActiveContextId(null);
    void clearOperationalCache();
  }), [clearOperationalCache]);

  const login = async (credentials: LoginCredentials) => {
    let loginGeneration: number | null = null;
    try {
      await clearOperationalCache();
      loginGeneration = await clearStoredSession();
      setUser(null);
      setContextos([]);
      setActiveContextId(null);
      const response = await authApi.login(credentials);
      const persisted = await persistSessionTokens(response, loginGeneration);
      if (!persisted) throw new SessionChangedError();
      await loadContexts(response.usuario);
    } catch (error) {
      if (loginGeneration !== null && getSessionGeneration() !== loginGeneration) throw error;
      await clearOperationalCache();
      await clearStoredSession();
      setUser(null);
      setContextos([]);
      setActiveContextId(null);
      throw error;
    }
  };

  const logout = async () => {
    const logoutGeneration = beginSessionTransition();
    let ownsLogout = false;
    try {
      await clearOperationalCache();
      await authApi.logout();
    } catch {
      // Ignorar errores de logout
    } finally {
      ownsLogout = getSessionGeneration() === logoutGeneration;
      if (ownsLogout) {
        await clearStoredSession();
        await clearOperationalCache();
        setUser(null);
        setContextos([]);
        setActiveContextId(null);
      }
    }
  };

  const selectContext = async (contextId: string) => {
    if (!contextos.some((context) => context.organizacionEmpresaId === contextId)) {
      throw new Error('Contexto no autorizado');
    }
    const selectedContext = contextos.find((context) => context.organizacionEmpresaId === contextId);
    await persistActiveContext(contextId);
    setActiveContextId(contextId);
    setUser((currentUser) => syncUserWithContext(currentUser, selectedContext));
    await clearOperationalCache();
    await loadContexts(user);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user && !!activeContextId,
        isLoading,
        login,
        logout,
        contextos,
        activeContextId,
        selectContext,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
