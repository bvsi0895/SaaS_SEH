import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/auth';
import { AUTH_SESSION_CHANGED_EVENT } from '../api/client';
import type { Usuario, LoginCredentials, RegisterData, ContextoAutorizado } from '../types';
import { syncUserWithContext } from './contextRole';

interface AuthContextType {
  user: Usuario | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: LoginCredentials) => Promise<Usuario>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
  updateUser: (user: Usuario) => void;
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
  const previousUserId = useRef<string | null>(null);

  const clearSessionCache = useCallback(() => {
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    const currentUserId = user?.id || null;
    if (previousUserId.current !== null && previousUserId.current !== currentUserId) {
      clearSessionCache();
    }
    previousUserId.current = currentUserId;
  }, [clearSessionCache, user?.id]);

  const loadContexts = useCallback(async (userToSync: Usuario | null = null) => {
    // Una identidad global no tiene contexto operativo. Evitar esta consulta
    // también impide que una respuesta de tenancy deje una identidad stale en
    // pantalla durante un refresh de sesión.
    const available = userToSync?.rol === 'ADMIN_SAAS' ? [] : await authApi.getContexts();
    const saved = localStorage.getItem('activeOrganizacionEmpresaId');
    const selected = available.some((context) => context.organizacionEmpresaId === saved)
      ? saved
      : available[0]?.organizacionEmpresaId || null;
    const selectedContext = available.find((context) => context.organizacionEmpresaId === selected);
    setContextos(available);
    setActiveContextId(selected);
    if (userToSync) setUser(syncUserWithContext(userToSync, selectedContext));
    if (selected) localStorage.setItem('activeOrganizacionEmpresaId', selected);
    else localStorage.removeItem('activeOrganizacionEmpresaId');
  }, []);

  const checkAuth = useCallback(async () => {
    setIsLoading(true);
    clearSessionCache();
    const token = localStorage.getItem('accessToken');
    if (!token) {
      setUser(null);
      setContextos([]);
      setActiveContextId(null);
      setIsLoading(false);
      return;
    }

    try {
      const userData = await authApi.getProfile();
      await loadContexts(userData);
    } catch {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('activeOrganizacionEmpresaId');
      setUser(null);
      setContextos([]);
      setActiveContextId(null);
    } finally {
      setIsLoading(false);
    }
  }, [clearSessionCache, loadContexts]);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    const revalidateSession = () => { void checkAuth(); };
    const revalidateStorageSession = (event: StorageEvent) => {
      if (event.key === 'accessToken' || event.key === 'refreshToken' || event.key === 'activeOrganizacionEmpresaId') {
        revalidateSession();
      }
    };
    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, revalidateSession);
    window.addEventListener('storage', revalidateStorageSession);
    return () => {
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, revalidateSession);
      window.removeEventListener('storage', revalidateStorageSession);
    };
  }, [checkAuth]);

  const login = async (credentials: LoginCredentials): Promise<Usuario> => {
    clearSessionCache();
    const response = await authApi.login(credentials);
    localStorage.setItem('accessToken', response.accessToken);
    localStorage.setItem('refreshToken', response.refreshToken);
    await loadContexts(response.usuario);
    return response.usuario;
  };

  const register = async (data: RegisterData) => {
    clearSessionCache();
    const response = await authApi.register(data);
    localStorage.setItem('accessToken', response.accessToken);
    localStorage.setItem('refreshToken', response.refreshToken);
    await loadContexts(response.usuario);
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Ignorar errores de logout
    } finally {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('activeOrganizacionEmpresaId');
      setUser(null);
      setContextos([]);
      setActiveContextId(null);
      clearSessionCache();
    }
  };

  const updateUser = (updatedUser: Usuario) => {
    setUser(updatedUser);
  };

  const selectContext = async (contextId: string) => {
    if (!contextos.some((context) => context.organizacionEmpresaId === contextId)) {
      throw new Error('Contexto no autorizado');
    }
    const selectedContext = contextos.find((context) => context.organizacionEmpresaId === contextId);
    localStorage.setItem('activeOrganizacionEmpresaId', contextId);
    setActiveContextId(contextId);
    setUser((currentUser) => syncUserWithContext(currentUser, selectedContext));
    clearSessionCache();
    await loadContexts(user);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        register,
        logout,
        updateUser,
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
