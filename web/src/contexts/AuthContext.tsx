/* eslint-disable react-refresh/only-export-components */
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

type SessionValidationMode = 'initial' | 'silent';

interface ResolvedSession {
  user: Usuario | null;
  contextos: ContextoAutorizado[];
  activeContextId: string | null;
}

function sessionFingerprint(session: ResolvedSession) {
  return JSON.stringify({
    user: session.user && {
      id: session.user.id,
      rol: session.user.rol,
      empresaId: session.user.empresaId,
      organizacionId: session.user.organizacionId || null,
      organizacionEmpresaId: session.user.organizacionEmpresaId || null,
      rolOrganizacion: session.user.rolOrganizacion || null,
    },
    activeContextId: session.activeContextId,
    contextos: session.contextos
      .map((context) => ({
        organizacionId: context.organizacionId,
        organizacionEmpresaId: context.organizacionEmpresaId,
        empresaId: context.empresaId,
        organizacionMiembroId: context.organizacionMiembroId,
        accesoEmpresaId: context.accesoEmpresaId,
        rol: context.rol,
        rolOrganizacion: context.rolOrganizacion || null,
        organizacionNombre: context.organizacionNombre || null,
        empresaNombre: context.empresaNombre || null,
      }))
      .sort((a, b) => a.organizacionEmpresaId.localeCompare(b.organizacionEmpresaId)),
  });
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Usuario | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [contextos, setContextos] = useState<ContextoAutorizado[]>([]);
  const [activeContextId, setActiveContextId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const sessionSnapshot = useRef<string | null>(null);

  const clearSessionCache = useCallback(() => {
    queryClient.clear();
  }, [queryClient]);

  const resolveSession = useCallback(async (userToSync: Usuario | null = null): Promise<ResolvedSession> => {
    // Una identidad global no tiene contexto operativo. Evitar esta consulta
    // también impide que una respuesta de tenancy deje una identidad stale en
    // pantalla durante un refresh de sesión.
    const available = userToSync?.rol === 'ADMIN_SAAS' ? [] : await authApi.getContexts();
    const saved = localStorage.getItem('activeOrganizacionEmpresaId');
    const selected = available.some((context) => context.organizacionEmpresaId === saved)
      ? saved
      : available[0]?.organizacionEmpresaId || null;
    const selectedContext = available.find((context) => context.organizacionEmpresaId === selected);
    return {
      user: syncUserWithContext(userToSync, selectedContext),
      contextos: available,
      activeContextId: selected,
    };
  }, []);

  const commitSession = useCallback((session: ResolvedSession) => {
    setContextos(session.contextos);
    setActiveContextId(session.activeContextId);
    setUser(session.user);
    if (session.activeContextId) localStorage.setItem('activeOrganizacionEmpresaId', session.activeContextId);
    else localStorage.removeItem('activeOrganizacionEmpresaId');
    sessionSnapshot.current = sessionFingerprint(session);
  }, []);

  const loadContexts = useCallback(async (userToSync: Usuario | null = null) => {
    const session = await resolveSession(userToSync);
    commitSession(session);
    return session.user;
  }, [commitSession, resolveSession]);

  const clearInvalidSession = useCallback(() => {
    sessionSnapshot.current = null;
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('activeOrganizacionEmpresaId');
    setUser(null);
    setContextos([]);
    setActiveContextId(null);
    clearSessionCache();
  }, [clearSessionCache]);

  const checkAuth = useCallback(async (mode: SessionValidationMode = 'initial') => {
    const isInitialValidation = mode === 'initial';
    if (isInitialValidation) setIsLoading(true);
    const token = localStorage.getItem('accessToken');
    if (!token) {
      clearInvalidSession();
      if (isInitialValidation) setIsLoading(false);
      return;
    }

    try {
      const userData = await authApi.getProfile();
      const nextSession = await resolveSession(userData);
      if (sessionSnapshot.current !== sessionFingerprint(nextSession)) {
        // Solo cambiaremos el árbol autenticado cuando la identidad o el
        // contexto autorizado realmente hayan cambiado. Una renovación normal
        // conserva MainLayout y los estados locales de sus formularios.
        clearSessionCache();
        commitSession(nextSession);
      }
    } catch {
      clearInvalidSession();
    } finally {
      if (isInitialValidation) setIsLoading(false);
    }
  }, [clearInvalidSession, clearSessionCache, commitSession, resolveSession]);

  useEffect(() => {
    void checkAuth('initial');
  }, [checkAuth]);

  useEffect(() => {
    const revalidateSession = () => { void checkAuth('silent'); };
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
      clearInvalidSession();
    }
  };

  const updateUser = (updatedUser: Usuario) => {
    setUser(updatedUser);
  };

  const selectContext = async (contextId: string) => {
    if (!contextos.some((context) => context.organizacionEmpresaId === contextId)) {
      throw new Error('Contexto no autorizado');
    }
    localStorage.setItem('activeOrganizacionEmpresaId', contextId);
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
