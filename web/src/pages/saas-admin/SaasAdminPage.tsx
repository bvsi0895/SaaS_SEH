import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  Divider, FormControl, Grid, InputLabel, LinearProgress, MenuItem, Select, Stack, Tab, Tabs,
  TextField, Typography,
} from '@mui/material';
import {
  Business as BusinessIcon, CheckCircle as CheckCircleIcon, Event as EventIcon,
  History as HistoryIcon, PauseCircle as PauseCircleIcon, PlayCircle as PlayCircleIcon,
  Search as SearchIcon, Warning as WarningIcon, Autorenew as AutorenewIcon,
  Logout as LogoutIcon,
} from '@mui/icons-material';
import PageHeader from '../../components/common/PageHeader';
import EmptyState from '../../components/common/EmptyState';
import LoadingScreen from '../../components/common/LoadingScreen';
import { useSnackbar } from '../../contexts/SnackbarContext';
import { saasApi, isSaasForbidden, isSaasNotFound, saasErrorMessage, type SaasAuditEntry, type SaasOrganization, type SaasPlan, type SaasSubscriptionState, type SaasSubscriptionStatus } from '../../api/saas';
import { queryKeys } from '../../queryKeys';
import { useAuth } from '../../contexts/AuthContext';
import { compareCommercialDates, formatAdministrativeTimestamp, formatCommercialDate, isCommercialDateTodayOrFuture } from '../../utils/commercialDates';

const PAGE_SIZE = 8;
const stateLabels: Record<SaasSubscriptionState, string> = {
  TRIAL: 'En demo', ACTIVA: 'Activa', SUSPENDIDA: 'Suspendida', VENCIDA: 'Vencida', CANCELADA: 'Cancelada',
};
const stateColors: Record<SaasSubscriptionState, 'info' | 'success' | 'warning' | 'error' | 'default'> = {
  TRIAL: 'info', ACTIVA: 'success', SUSPENDIDA: 'warning', VENCIDA: 'error', CANCELADA: 'default',
};
const formatDate = (value: string | null | undefined) => formatCommercialDate(value);
const expiry = (organization: SaasOrganization) => {
  const subscription = organization.suscripcion;
  if (!subscription) return null;
  return subscription.estado === 'TRIAL' ? subscription.pruebaFinalizaEn : subscription.finPeriodo;
};

type Operation = 'trial' | 'activate' | 'renew' | 'suspend' | 'cancel';

function activationLabel(state: SaasSubscriptionState) {
  if (state === 'ACTIVA') return 'Cambiar plan';
  if (state === 'SUSPENDIDA' || state === 'CANCELADA') return 'Reactivar suscripción';
  return 'Activar suscripción';
}

function operationTitle(operation: Operation, state?: SaasSubscriptionState) {
  if (operation === 'trial') return 'Iniciar demo';
  if (operation === 'activate') return state ? activationLabel(state) : 'Activar suscripción';
  if (operation === 'renew') return 'Renovar suscripción';
  if (operation === 'suspend') return 'Suspender suscripción';
  return 'Cancelar suscripción';
}

function MetricCard({ label, value, color, icon }: { label: string; value: number; color: string; icon: React.ReactNode }) {
  return <Card sx={{ height: '100%', borderTop: `4px solid ${color}` }}><CardContent><Stack direction="row" justifyContent="space-between" alignItems="center"><Box><Typography variant="body2" color="text.secondary">{label}</Typography><Typography variant="h4" sx={{ mt: 0.5, fontWeight: 700 }}>{value}</Typography></Box><Box sx={{ color, display: 'flex' }}>{icon}</Box></Stack></CardContent></Card>;
}

function AccessDenied() {
  return <Box><PageHeader title="Administración SaaS" subtitle="Panel central de suscripciones" /><Alert severity="error">Acceso denegado. Se requiere una autorización activa de Administrador SaaS.</Alert></Box>;
}

function OrganizationDetailDialog({
  selected,
  tab,
  onTabChange,
  detail,
  audit,
  onOperation,
  onClose,
}: {
  selected: SaasOrganization;
  tab: number;
  onTabChange: (value: number) => void;
  detail: { isPending: boolean; isError: boolean; error: unknown; data?: SaasSubscriptionStatus };
  audit: { isPending: boolean; data?: SaasAuditEntry[] };
  onOperation: (operation: Operation) => void;
  onClose: () => void;
}) {
  const subscription = detail.data;
  const noSubscription = isSaasNotFound(detail.error);
  return <Dialog open onClose={onClose} fullWidth maxWidth="md">
    <DialogTitle>{selected.nombre}</DialogTitle>
    <DialogContent dividers>
      <Tabs value={tab} onChange={(_, value) => onTabChange(value)} sx={{ mb: 2 }}>
        <Tab label="Estado y acciones" />
        <Tab label="Historial comercial" />
      </Tabs>
      {tab === 0 && <Stack spacing={2}>
        {detail.isPending && <LinearProgress />}
        {detail.isError && !noSubscription && <Alert severity="error">{saasErrorMessage(detail.error, 'No se pudo cargar el estado de la consultora.')}</Alert>}
        {noSubscription && <Alert severity="info">Sin suscripción. Podés iniciar el período de demo para esta consultora.</Alert>}
        {subscription && <>
          <Grid container spacing={2}>
            {[
              ['Estado', stateLabels[subscription.estadoEfectivo]],
              ['Plan', subscription.plan.nombre],
              ['Inicio', formatAdministrativeTimestamp(subscription.inicio)],
              ['Vencimiento', formatCommercialDate(subscription.estado === 'TRIAL' ? subscription.pruebaFinalizaEn : subscription.finPeriodo)],
              ['Días restantes', subscription.diasRestantes === null ? 'Sin fecha' : String(subscription.diasRestantes)],
            ].map(([label, value]) => <Grid item xs={6} md={3} key={label}>
              <Typography variant="caption" color="text.secondary">{label}</Typography>
              <Typography fontWeight={600}>{value}</Typography>
            </Grid>)}
          </Grid>
          <Divider />
          <Typography variant="subtitle1">Uso contratado</Typography>
          <Stack spacing={1}>
            <Box>
              <Stack direction="row" justifyContent="space-between"><Typography variant="body2">Usuarios</Typography><Typography variant="body2">{selected.miembros} / {subscription.plan.maxUsuarios}</Typography></Stack>
              <LinearProgress variant="determinate" value={Math.min(100, (selected.miembros / subscription.plan.maxUsuarios) * 100)} />
            </Box>
            <Box>
              <Stack direction="row" justifyContent="space-between"><Typography variant="body2">Empresas</Typography><Typography variant="body2">{selected.empresas} / {subscription.plan.maxEmpresas}</Typography></Stack>
              <LinearProgress variant="determinate" value={Math.min(100, (selected.empresas / subscription.plan.maxEmpresas) * 100)} />
            </Box>
          </Stack>
          <Typography variant="caption" color="text.secondary">Los consumos y límites provienen de los endpoints administrativos; no se estiman desde el frontend.</Typography>
        </>}
        {(subscription || noSubscription) && <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} flexWrap="wrap">
          {!subscription && <Button startIcon={<PlayCircleIcon />} variant="contained" onClick={() => onOperation('trial')}>Iniciar demo</Button>}
          {subscription && <>
            {subscription.estado !== 'ACTIVA' ? <Button startIcon={<CheckCircleIcon />} variant="outlined" onClick={() => onOperation('activate')}>{activationLabel(subscription.estado)}</Button> : null}
            {subscription.estado === 'ACTIVA' && <>
              <Button startIcon={<CheckCircleIcon />} variant="outlined" onClick={() => onOperation('activate')}>Cambiar plan</Button>
              <Button startIcon={<AutorenewIcon />} variant="outlined" onClick={() => onOperation('renew')}>Renovar</Button>
            </>}
            {(subscription.estado === 'TRIAL' || subscription.estado === 'ACTIVA') && <Button startIcon={<PauseCircleIcon />} color="warning" variant="outlined" onClick={() => onOperation('suspend')}>Suspender</Button>}
            {(subscription.estado === 'TRIAL' || subscription.estado === 'ACTIVA' || subscription.estado === 'SUSPENDIDA') && <Button startIcon={<WarningIcon />} color="error" variant="outlined" onClick={() => onOperation('cancel')}>Cancelar</Button>}
          </>}
        </Stack>}
      </Stack>}
      {tab === 1 && <Stack spacing={1}>
        {audit.isPending ? <LinearProgress /> : audit.data?.length ? audit.data.map((entry) => <Card variant="outlined" key={entry.id} sx={{ boxShadow: 'none' }}>
          <CardContent sx={{ py: 1.5, '&:last-child': { pb: 1.5 } }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1}><Typography fontWeight={600}>{entry.evento}</Typography><Typography variant="caption" color="text.secondary">{formatAdministrativeTimestamp(entry.creadoEn)}</Typography></Stack>
            <Typography variant="body2">{entry.motivo || 'Sin motivo informado'}</Typography>
          </CardContent>
        </Card>) : <Typography color="text.secondary">No hay movimientos registrados.</Typography>}
      </Stack>}
    </DialogContent>
    <DialogActions><Button onClick={onClose}>Cerrar</Button></DialogActions>
  </Dialog>;
}

export default function SaasAdminPage() {
  const queryClient = useQueryClient();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { showSuccess, showError } = useSnackbar();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState<'TODOS' | SaasSubscriptionState>('TODOS');
  const [planFilter, setPlanFilter] = useState('TODOS');
  const [page, setPage] = useState(0);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [reason, setReason] = useState('');
  const [trialDays, setTrialDays] = useState('15');
  const [planId, setPlanId] = useState('');
  const [finPeriodo, setFinPeriodo] = useState('');

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const plans = useQuery({ queryKey: queryKeys.saasAdminPlans(user?.id), queryFn: saasApi.listPlans, enabled: !!user?.id });
  const organizations = useQuery({ queryKey: queryKeys.saasAdminOrganizations(user?.id), queryFn: saasApi.listOrganizations, enabled: !!user?.id && plans.isSuccess });
  const selected = organizations.data?.find((item) => item.id === selectedId) || null;
  const detail = useQuery({ queryKey: queryKeys.saasAdminOrganization(user?.id, selectedId), queryFn: () => saasApi.getOrganization(selectedId!), enabled: !!user?.id && !!selectedId });
  const audit = useQuery({ queryKey: queryKeys.saasAdminAudit(user?.id, selectedId), queryFn: () => saasApi.listAudit(selectedId!), enabled: !!user?.id && !!selectedId && tab === 1 });

  const filtered = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase('es');
    return (organizations.data || []).filter((item) => {
      const matchesText = !normalized || item.nombre.toLocaleLowerCase('es').includes(normalized);
      const state = item.suscripcion?.estadoEfectivo;
      const matchesState = stateFilter === 'TODOS' ? true : state === stateFilter;
      const matchesPlan = planFilter === 'TODOS' ? true : item.suscripcion?.plan.id === planFilter;
      return matchesText && matchesState && matchesPlan;
    });
  }, [organizations.data, planFilter, search, stateFilter]);
  const pageItems = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

  const metrics = useMemo(() => {
    const values = organizations.data || [];
    const count = (state: SaasSubscriptionState) => values.filter((item) => item.suscripcion?.estadoEfectivo === state).length;
    return { total: values.length, trial: count('TRIAL'), active: count('ACTIVA'), suspended: count('SUSPENDIDA'), canceled: count('CANCELADA'), expired: count('VENCIDA') };
  }, [organizations.data]);
  const upcoming = useMemo(() => (organizations.data || []).filter((item) => {
    const date = expiry(item);
    return isCommercialDateTodayOrFuture(date);
  }).sort((a, b) => compareCommercialDates(expiry(a)!, expiry(b)!)).slice(0, 5), [organizations.data]);

  const resetFilters = () => { setSearch(''); setStateFilter('TODOS'); setPlanFilter('TODOS'); setPage(0); };
  const openOperation = (next: Operation) => {
    setOperation(next);
    setReason('');
    setTrialDays('15');
    setPlanId(selected?.suscripcion?.plan.id || plans.data?.[0]?.id || '');
    setFinPeriodo('');
  };
  const mutation = useMutation({
    mutationFn: async () => {
      if (!selectedId || !reason.trim()) throw new Error('Ingresá el motivo de la operación.');
      if (operation === 'trial') return saasApi.startTrial(selectedId, { planId: planId || undefined, dias: Number(trialDays), motivo: reason.trim() });
      if (operation === 'activate') return saasApi.activate(selectedId, { planId: planId || undefined, finPeriodo: finPeriodo || undefined, motivo: reason.trim() });
      if (operation === 'renew') return saasApi.renew(selectedId, { planId: planId || undefined, finPeriodo, motivo: reason.trim() });
      if (operation === 'suspend') return saasApi.suspend(selectedId, reason.trim());
      return saasApi.cancel(selectedId, reason.trim());
    },
    onSuccess: () => { showSuccess('Operación comercial registrada.'); setOperation(null); void queryClient.invalidateQueries({ queryKey: queryKeys.saasAdminOrganizations(user?.id) }); void queryClient.invalidateQueries({ queryKey: queryKeys.saasAdminOrganization(user?.id, selectedId) }); void queryClient.invalidateQueries({ queryKey: queryKeys.saasAdminAudit(user?.id, selectedId) }); },
    onError: (error) => showError(error instanceof Error && !('response' in error) ? error.message : saasErrorMessage(error)),
  });

  if (plans.isPending) return <LoadingScreen message="Verificando autorización SaaS..." />;
  if (isSaasForbidden(plans.error)) return <AccessDenied />;
  if (plans.isError) return <Alert severity="error">{saasErrorMessage(plans.error, 'No se pudo cargar el catálogo de planes.')}</Alert>;
  if (organizations.isPending) return <LoadingScreen message="Cargando consultoras..." />;
  if (organizations.isError) return isSaasForbidden(organizations.error) ? <AccessDenied /> : <Alert severity="error">{saasErrorMessage(organizations.error, 'No se pudo cargar el panel SaaS.')}</Alert>;

  return <Box sx={{ maxWidth: 1600, mx: 'auto', px: { xs: 2, md: 4 }, py: { xs: 2, md: 3 }, width: '100%', minWidth: 0, overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 3 }}>
    <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'flex-start' }} spacing={1} sx={{ minWidth: 0 }}>
      <PageHeader title="Administración SaaS" subtitle="Control central de consultoras, planes y suscripciones" />
      <Button startIcon={<LogoutIcon />} variant="outlined" onClick={() => void handleLogout()}>Cerrar sesión</Button>
    </Stack>
    <Grid container spacing={2} sx={{ width: '100%', minWidth: 0 }}>
      <Grid item xs={6} md={2}><MetricCard label="Consultoras" value={metrics.total} color="#1976d2" icon={<BusinessIcon />} /></Grid>
      <Grid item xs={6} md={2}><MetricCard label="En demo" value={metrics.trial} color="#0288d1" icon={<EventIcon />} /></Grid>
      <Grid item xs={6} md={2}><MetricCard label="Activas" value={metrics.active} color="#2e7d32" icon={<CheckCircleIcon />} /></Grid>
      <Grid item xs={6} md={2}><MetricCard label="Suspendidas" value={metrics.suspended} color="#ed6c02" icon={<PauseCircleIcon />} /></Grid>
      <Grid item xs={6} md={2}><MetricCard label="Vencidas" value={metrics.expired} color="#d32f2f" icon={<WarningIcon />} /></Grid>
      <Grid item xs={6} md={2}><MetricCard label="Canceladas" value={metrics.canceled} color="#616161" icon={<HistoryIcon />} /></Grid>
    </Grid>
    <Grid container spacing={3}>
      <Grid item xs={12} md={8}>
        <Card><CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }} justifyContent="space-between" sx={{ mb: 2 }}>
            <Typography variant="h6">Consultoras</Typography>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ width: { xs: '100%', md: 'auto' } }}>
              <TextField value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} placeholder="Buscar por nombre" inputProps={{ 'aria-label': 'Buscar consultoras' }} InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1, color: 'text.secondary' }} /> }} sx={{ minWidth: 0, width: { xs: '100%', md: 240 } }} />
              <FormControl size="small" sx={{ minWidth: 145 }}><InputLabel>Estado</InputLabel><Select value={stateFilter} label="Estado" onChange={(event) => { setStateFilter(event.target.value as typeof stateFilter); setPage(0); }}><MenuItem value="TODOS">Todos</MenuItem>{Object.entries(stateLabels).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}</Select></FormControl>
              <FormControl size="small" sx={{ minWidth: 145 }}><InputLabel>Plan</InputLabel><Select value={planFilter} label="Plan" onChange={(event) => { setPlanFilter(event.target.value); setPage(0); }}><MenuItem value="TODOS">Todos</MenuItem>{plans.data.map((plan) => <MenuItem key={plan.id} value={plan.id}>{plan.nombre}</MenuItem>)}</Select></FormControl>
              <Button onClick={resetFilters}>Limpiar</Button>
            </Stack>
          </Stack>
          {pageItems.length === 0 ? <EmptyState title="No hay consultoras" description="No hay resultados con los filtros actuales." /> : <Stack spacing={1.5}>{pageItems.map((item) => <Card variant="outlined" key={item.id} sx={{ boxShadow: 'none' }}><CardContent sx={{ '&:last-child': { pb: 2 } }}><Stack direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems={{ md: 'center' }} justifyContent="space-between"><Box><Typography fontWeight={600}>{item.nombre}</Typography><Typography variant="body2" color="text.secondary">{item.miembros} usuarios · {item.empresas} empresas · {item.suscripcion?.plan.nombre || 'Sin suscripción'}</Typography></Box><Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>{item.suscripcion ? <Chip label={stateLabels[item.suscripcion.estadoEfectivo]} color={stateColors[item.suscripcion.estadoEfectivo]} size="small" /> : <Chip label="Sin suscripción" size="small" />}<Button size="small" onClick={() => { setSelectedId(item.id); setTab(0); }}>Ver detalle</Button></Stack></Stack></CardContent></Card>)}</Stack>}
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 2 }}><Typography variant="caption" color="text.secondary">{filtered.length} resultado(s) · página {page + 1} de {totalPages}</Typography><Stack direction="row" spacing={1}><Button size="small" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>Anterior</Button><Button size="small" disabled={page + 1 >= totalPages} onClick={() => setPage((value) => value + 1)}>Siguiente</Button></Stack></Stack>
        </CardContent></Card>
      </Grid>
      <Grid item xs={12} md={4}><Card><CardContent><Typography variant="h6" gutterBottom>Próximos vencimientos</Typography>{upcoming.length === 0 ? <Typography color="text.secondary">No hay vencimientos informados por la API.</Typography> : <Stack spacing={1.5}>{upcoming.map((item) => <Box key={item.id}><Stack direction="row" justifyContent="space-between" spacing={1}><Typography variant="body2" noWrap>{item.nombre}</Typography><Typography variant="body2" color="text.secondary">{formatDate(expiry(item))}</Typography></Stack><Typography variant="caption" color="text.secondary">{item.suscripcion ? stateLabels[item.suscripcion.estadoEfectivo] : ''}</Typography></Box>)}</Stack>}</CardContent></Card></Grid>
    </Grid>

    {selected && <OrganizationDetailDialog selected={selected} tab={tab} onTabChange={setTab} detail={detail} audit={audit} onOperation={openOperation} onClose={() => setSelectedId(null)} />}

    <Dialog open={!!operation} onClose={() => !mutation.isPending && setOperation(null)} fullWidth maxWidth="sm"><DialogTitle>{operation ? operationTitle(operation, selected?.suscripcion?.estado) : 'Operación comercial'}</DialogTitle><DialogContent><Typography sx={{ mb: 2 }}>La operación se registrará en la auditoría de {selected?.nombre}. Confirmá el motivo antes de continuar.</Typography>{(operation === 'trial' || operation === 'activate' || operation === 'renew') && <><FormControl fullWidth sx={{ mb: 2 }}><InputLabel>Plan</InputLabel><Select data-testid="commercial-plan-select" value={planId} label="Plan" disabled={operation === 'renew'} onChange={(event) => setPlanId(event.target.value)}>{plans.data.map((plan: SaasPlan) => <MenuItem key={plan.id} value={plan.id}>{plan.nombre} · {plan.maxUsuarios} usuarios · {plan.maxEmpresas} empresas</MenuItem>)}</Select></FormControl>{operation === 'renew' && selected?.suscripcion && <Alert severity="info" sx={{ mb: 2 }}>Vencimiento vigente: {formatCommercialDate(expiry(selected))}</Alert>}{operation === 'trial' && <TextField fullWidth type="number" label="Días de demo" value={trialDays} onChange={(event) => setTrialDays(event.target.value)} inputProps={{ min: 1, max: 365 }} sx={{ mb: 2 }} />}{operation === 'activate' && <TextField fullWidth type="date" label="Fin del período (opcional)" value={finPeriodo} onChange={(event) => setFinPeriodo(event.target.value)} InputLabelProps={{ shrink: true }} sx={{ mb: 2 }} />}{operation === 'renew' && <TextField fullWidth required type="date" label="Nuevo vencimiento" value={finPeriodo} onChange={(event) => setFinPeriodo(event.target.value)} InputLabelProps={{ shrink: true }} sx={{ mb: 2 }} />}</>}<TextField fullWidth required multiline minRows={3} label="Motivo" value={reason} onChange={(event) => setReason(event.target.value)} helperText="Obligatorio para registrar la operación." /></DialogContent><DialogActions><Button onClick={() => setOperation(null)} disabled={mutation.isPending}>Volver</Button><Button variant="contained" color={operation === 'cancel' ? 'error' : 'primary'} onClick={() => mutation.mutate()} disabled={mutation.isPending || !reason.trim() || (operation === 'renew' && !finPeriodo)}>{mutation.isPending ? 'Procesando...' : 'Confirmar'}</Button></DialogActions></Dialog>
  </Box>;
}
