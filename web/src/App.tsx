import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import MainLayout from './layouts/MainLayout';
import AuthLayout from './layouts/AuthLayout';
import LoginPage from './pages/auth/LoginPage';
import RegisterConsultoraPage from './pages/auth/RegisterConsultoraPage';
import PendingVerificationPage from './pages/auth/PendingVerificationPage';
import VerifyEmailPage from './pages/auth/VerifyEmailPage';
import LegalPage from './pages/auth/LegalPage';
import DashboardPage from './pages/dashboard/DashboardPage';
import InspeccionesPage from './pages/inspecciones/InspeccionesPage';
import InspeccionDetailPage from './pages/inspecciones/InspeccionDetailPage';
import NuevaInspeccionPage from './pages/inspecciones/NuevaInspeccionPage';
import ChecklistsPage from './pages/checklists/ChecklistsPage';
import ChecklistDetailPage from './pages/checklists/ChecklistDetailPage';
import HallazgosPage from './pages/hallazgos/HallazgosPage';
import HallazgoDetailPage from './pages/hallazgos/HallazgoDetailPage';
import AccionesPage from './pages/acciones/AccionesPage';
import AccionDetailPage from './pages/acciones/AccionDetailPage';
import UsuariosPage from './pages/usuarios/UsuariosPage';
import PerfilPage from './pages/perfil/PerfilPage';
import LoadingScreen from './components/common/LoadingScreen';
import AdministracionPage from './pages/administracion/AdministracionPage';
import SaasAdminPage from './pages/saas-admin/SaasAdminPage';
import PasswordRecoveryRequestPage from './pages/auth/PasswordRecoveryRequestPage';
import PasswordRecoveryResetPage from './pages/auth/PasswordRecoveryResetPage';
import ActividadesPage from './pages/actividades/ActividadesPage';
import NuevaActividadPage from './pages/actividades/NuevaActividadPage';
import ActividadDetailPage from './pages/actividades/ActividadDetailPage';

function PrivateRoute({ children, allowGlobalSaas = false }: { children: React.ReactNode; allowGlobalSaas?: boolean }) {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!isAuthenticated) return <Navigate to="/login" replace />;
  const isGlobalSaas = user?.rol === 'ADMIN_SAAS';
  if (isGlobalSaas && !allowGlobalSaas) return <Navigate to="/saas-admin" replace />;
  if (!isGlobalSaas && allowGlobalSaas) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function PublicRoute({
  children,
  allowAuthenticated = false,
}: {
  children: React.ReactNode;
  allowAuthenticated?: boolean;
}) {
  const { isAuthenticated, isLoading, user } = useAuth();

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (allowAuthenticated || !isAuthenticated) return <>{children}</>;
  return <Navigate to={user?.rol === 'ADMIN_SAAS' ? '/saas-admin' : '/'} replace />;
}

export default function App() {
  return (
    <Routes>
      {/* Rutas públicas */}
      <Route
        path="/login"
        element={
          <PublicRoute>
            <AuthLayout>
              <LoginPage />
            </AuthLayout>
          </PublicRoute>
        }
      />
      <Route path="/recuperar-contrasena" element={<PublicRoute allowAuthenticated><AuthLayout><PasswordRecoveryRequestPage /></AuthLayout></PublicRoute>} />
      <Route path="/restablecer-contrasena" element={<PublicRoute allowAuthenticated><AuthLayout><PasswordRecoveryResetPage /></AuthLayout></PublicRoute>} />
      <Route path="/register" element={<Navigate to="/registrar-consultora" replace />} />
      <Route path="/registrar-consultora" element={<PublicRoute allowAuthenticated><RegisterConsultoraPage /></PublicRoute>} />
      <Route path="/registro-consultora/pendiente" element={<PublicRoute allowAuthenticated><PendingVerificationPage /></PublicRoute>} />
      <Route path="/verificar-correo" element={<PublicRoute allowAuthenticated><VerifyEmailPage /></PublicRoute>} />
      <Route path="/terminos" element={<LegalPage title="Términos y condiciones" version="v1-preliminar-2026-12-01"><h2>1. Alcance</h2><p>SEH ofrece herramientas de gestión para consultoras de Seguridad e Higiene. El acceso de prueba permite evaluar la plataforma durante el período informado en el registro.</p><h2>2. Uso responsable</h2><p>La persona responsable debe mantener sus credenciales seguras, utilizar información autorizada y respetar la normativa aplicable a su actividad profesional.</p><h2>3. Cuenta y servicio</h2><p>La cuenta se habilita después de verificar el correo. La demo puede finalizar o modificarse según las condiciones comerciales que se comuniquen antes de contratar un plan.</p><h2>4. Revisión jurídica pendiente</h2><p>Este texto es una base operativa preliminar y no reemplaza los términos definitivos que debe aprobar la asesoría jurídica.</p></LegalPage>} />
      <Route path="/privacidad" element={<LegalPage title="Política de privacidad" version="v1-preliminar-2026-12-01"><h2>1. Datos tratados</h2><p>SEH registra datos de contacto, identidad, organización y actividad necesarios para crear y operar la cuenta solicitada.</p><h2>2. Finalidad</h2><p>Los datos se utilizan para verificar el correo, prestar el servicio, proteger la cuenta, gestionar la demo y atender solicitudes de soporte.</p><h2>3. Seguridad y conservación</h2><p>Las credenciales se almacenan protegidas y los tokens de verificación se guardan únicamente como hash. Los datos se conservan según las obligaciones legales y operativas aplicables.</p><h2>4. Revisión jurídica pendiente</h2><p>Este texto es preliminar y debe ser completado y aprobado por la asesoría jurídica, incluyendo derechos, responsables y canales de contacto definitivos.</p></LegalPage>} />

      <Route
        path="/saas-admin"
        element={
          <PrivateRoute allowGlobalSaas>
            <SaasAdminPage />
          </PrivateRoute>
        }
      />

      {/* Rutas privadas */}
      <Route
        path="/"
        element={
          <PrivateRoute>
            <MainLayout />
          </PrivateRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="inspecciones" element={<InspeccionesPage />} />
        <Route path="inspecciones/nueva" element={<NuevaInspeccionPage />} />
        <Route path="inspecciones/:id" element={<InspeccionDetailPage />} />
        <Route path="checklists" element={<ChecklistsPage />} />
        <Route path="checklists/:id" element={<ChecklistDetailPage />} />
        <Route path="hallazgos" element={<HallazgosPage />} />
        <Route path="hallazgos/:id" element={<HallazgoDetailPage />} />
        <Route path="acciones" element={<AccionesPage />} />
        <Route path="acciones/:id" element={<AccionDetailPage />} />
        <Route path="actividades" element={<ActividadesPage />} />
        <Route path="actividades/nueva" element={<NuevaActividadPage />} />
        <Route path="actividades/:id" element={<ActividadDetailPage />} />
        <Route path="usuarios" element={<UsuariosPage />} />
        <Route path="administracion" element={<AdministracionPage />} />
        <Route path="perfil" element={<PerfilPage />} />
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
