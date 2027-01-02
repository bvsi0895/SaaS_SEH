import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  List,
  ListItem,
  ListItemText,
  TextField,
  Typography,
} from "@mui/material";
import PageHeader from "../../components/common/PageHeader";
import StatusChip from "../../components/common/StatusChip";
import LocationMapDialog from "../../components/common/LocationMapDialog";
import {
  actividadesApi,
  type UbicacionActividadDto,
} from "../../api/actividades";
import { useAuth } from "../../contexts/AuthContext";
import { useSnackbar } from "../../contexts/SnackbarContext";
import type { ActividadTecnica, TipoActividadTecnica } from "../../types";
import {
  getLocationVerificationColor,
  getLocationVerificationLabel,
} from "../../utils/locationDisplay";
import { formatOperationalDateTime } from "../../utils/operationalDates";

const typeLabels: Record<TipoActividadTecnica, string> = {
  INSPECCION: "Inspección",
  CAPACITACION: "Capacitación",
  INVESTIGACION_ACCIDENTE: "Investigación de accidente",
  SEGUIMIENTO: "Seguimiento",
  SIMULACRO: "Simulacro",
  RELEVAMIENTO: "Relevamiento",
  REUNION: "Reunión",
  OTRA: "Otra",
};
const dateTime = (value?: string | null) =>
  value ? formatOperationalDateTime(value) : "Sin registrar";
const person = (value?: { nombre: string; apellido: string } | null) =>
  value ? `${value.nombre} ${value.apellido}` : "Sin asignar";
const evidenceFilename = (reference: string) => reference.split("/").pop() || reference;

export default function ActividadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showSuccess, showError } = useSnackbar();
  const { user, activeContextId } = useAuth();
  const activityKey = [
    "actividades-tecnicas",
    activeContextId,
    user?.id,
    user?.rol,
  ] as const;
  const [locationAction, setLocationAction] = useState<
    "start" | "finish" | null
  >(null);
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [precision, setPrecision] = useState("");
  const [exception, setException] = useState(
    "Ubicación no disponible desde la aplicación web",
  );
  const [locationError, setLocationError] = useState<string | null>(null);
  const activity = useQuery({
    queryKey: [...activityKey, id || ""],
    queryFn: () => actividadesApi.getById(id!),
    enabled: !!id,
  });
  const [photoPreviews, setPhotoPreviews] = useState<Array<{ filename: string; url: string }>>([]);
  const [selectedPhoto, setSelectedPhoto] = useState<{ filename: string; url: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const created: Array<{ filename: string; url: string }> = [];
    const photos = (activity.data?.evidencias || []).filter((item) => item.tipo === "FOTO");
    setPhotoPreviews([]);
    setSelectedPhoto(null);
    setPhotoError(null);
    if (!id || photos.length === 0) return () => undefined;

    Promise.all(photos.map(async (item) => {
      const filename = evidenceFilename(item.referencia);
      const blob = await actividadesApi.getEvidencePhoto(id, filename);
      const preview = { filename, url: URL.createObjectURL(blob) };
      created.push(preview);
      return preview;
    }))
      .then((previews) => {
        if (cancelled) previews.forEach((preview) => URL.revokeObjectURL(preview.url));
        else setPhotoPreviews(previews);
      })
      .catch(() => {
        created.forEach((preview) => URL.revokeObjectURL(preview.url));
        if (!cancelled) setPhotoError("No se pudieron recuperar las fotografías");
      });

    return () => {
      cancelled = true;
      created.forEach((preview) => URL.revokeObjectURL(preview.url));
    };
  }, [activity.data?.evidencias, id]);
  const invalidate = async (updated?: ActividadTecnica) => {
    if (updated)
      queryClient.setQueryData([...activityKey, updated.id], updated);
    await queryClient.invalidateQueries({
      queryKey: activityKey,
    });
    await queryClient.invalidateQueries({
      queryKey: [...activityKey, id || ""],
    });
  };
  const transition = useMutation({
    mutationFn: ({
      action,
      location,
    }: {
      action: "start" | "finish";
      location: UbicacionActividadDto;
    }) =>
      action === "start"
        ? actividadesApi.start(id!, location)
        : actividadesApi.finish(id!, location),
    onSuccess: async (updated) => {
      await invalidate(updated);
      setLocationAction(null);
      showSuccess(
        updated.estado === "EN_CURSO"
          ? "Actividad iniciada"
          : "Actividad finalizada",
      );
    },
    onError: () => showError("No se pudo cambiar el estado de la actividad"),
  });
  const cancel = useMutation({
    mutationFn: () => actividadesApi.cancel(id!),
    onSuccess: async (updated) => {
      await invalidate(updated);
      showSuccess("Actividad cancelada");
    },
    onError: () => showError("No se pudo cancelar la actividad"),
  });

  const openLocationDialog = (action: "start" | "finish") => {
    setLatitude("");
    setLongitude("");
    setPrecision("");
    setException("Ubicación no disponible desde la aplicación web");
    setLocationError(null);
    setLocationAction(action);
  };
  const submitLocation = () => {
    const hasLatitude = latitude.trim() !== "";
    const hasLongitude = longitude.trim() !== "";
    if (hasLatitude !== hasLongitude) {
      setLocationError("Completá latitud y longitud juntas.");
      return;
    }
    if (!hasLatitude && !exception.trim()) {
      setLocationError("Informá coordenadas o documentá por qué no hay GPS.");
      return;
    }
    const location: UbicacionActividadDto =
      hasLatitude && hasLongitude
        ? {
            latitud: Number(latitude),
            longitud: Number(longitude),
            ...(precision ? { precisionMetros: Number(precision) } : {}),
          }
        : { excepcion: exception.trim() };
    if (
      hasLatitude &&
      (!Number.isFinite(location.latitud) ||
        !Number.isFinite(location.longitud))
    ) {
      setLocationError("Las coordenadas deben ser numéricas.");
      return;
    }
    transition.mutate({ action: locationAction!, location });
  };

  if (activity.isLoading) return <Box> Cargando actividad... </Box>;
  if (activity.isError || !activity.data)
    return (
      <Alert severity="error">
        No se pudo cargar la actividad o ya no pertenece al contexto activo.
      </Alert>
    );
  const item = activity.data;
  const perimeterConfigured = item.establecimiento?.latitud != null
    && item.establecimiento?.longitud != null
    && item.establecimiento?.radioMetros != null;
  const canStart = item.estado === "PROGRAMADA";
  const canFinish = item.estado === "EN_CURSO";
  const canCancel = item.estado === "PROGRAMADA" || item.estado === "EN_CURSO";
  return (
    <Box>
      <PageHeader
        title={typeLabels[item.tipo] || item.tipo}
        subtitle={`Actividad ${item.id}`}
        breadcrumbs={[
          { label: "Visitas y actividades", path: "/actividades" },
          { label: "Detalle" },
        ]}
        action={{
          label: "Volver",
          onClick: () => navigate("/actividades"),
          icon: "back",
        }}
      />
      <Grid container spacing={3}>
        <Grid item xs={12} md={8}>
          <Card>
            <CardContent>
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 2,
                  mb: 2,
                }}
              >
                <Typography variant="h6">Estado de la actividad</Typography>
                <StatusChip status={item.estado} />
              </Box>
              <Grid container spacing={2}>
                <Grid item xs={12} sm={6}>
                  <Typography variant="caption" color="text.secondary">
                    Establecimiento
                  </Typography>
                  <Typography>{item.establecimiento?.nombre || "-"}</Typography>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <Typography variant="caption" color="text.secondary">
                    Profesional responsable
                  </Typography>
                  <Typography>{person(item.tecnico)}</Typography>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <Typography variant="caption" color="text.secondary">
                    Programada
                  </Typography>
                  <Typography>{dateTime(item.fechaProgramada)}</Typography>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <Typography variant="caption" color="text.secondary">
                    Origen
                  </Typography>
                  <Typography>
                    {item.fuenteRegistro === "WEB"
                      ? "Web"
                      : `Celular (${item.fuenteRegistro})`}
                  </Typography>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <Typography variant="caption" color="text.secondary">
                    Inicio registrado
                  </Typography>
                  <Typography>{dateTime(item.inicio)}</Typography>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <Typography variant="caption" color="text.secondary">
                    Finalización registrada
                  </Typography>
                  <Typography>{dateTime(item.fin)}</Typography>
                </Grid>
                <Grid item xs={12}>
                  <Typography variant="caption" color="text.secondary">
                    Responsable del sector
                  </Typography>
                  <Typography>
                    {item.responsableSectorNombre || "-"}
                    {item.responsableSectorCargo
                      ? ` · ${item.responsableSectorCargo}`
                      : ""}
                  </Typography>
                </Grid>
                <Grid item xs={12}>
                  <Typography variant="caption" color="text.secondary">
                    Descripción
                  </Typography>
                  <Typography sx={{ whiteSpace: "pre-wrap" }}>
                    {item.descripcion || "Sin descripción"}
                  </Typography>
                </Grid>
                <Grid item xs={12}>
                  <Typography variant="caption" color="text.secondary">
                    Observaciones
                  </Typography>
                  <Typography sx={{ whiteSpace: "pre-wrap" }}>
                    {item.observaciones || "Sin observaciones"}
                  </Typography>
                </Grid>
              </Grid>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 3 }}>
                {canStart && (
                  <Button
                    variant="contained"
                    onClick={() => openLocationDialog("start")}
                    disabled={transition.isPending}
                  >
                    Iniciar actividad
                  </Button>
                )}
                {canFinish && (
                  <Button
                    variant="contained"
                    onClick={() => openLocationDialog("finish")}
                    disabled={transition.isPending}
                  >
                    Finalizar actividad
                  </Button>
                )}
                {canCancel && (
                  <Button
                    color="error"
                    variant="outlined"
                    onClick={() => {
                      if (window.confirm("¿Cancelar esta actividad?"))
                        cancel.mutate();
                    }}
                    disabled={cancel.isPending}
                  >
                    Cancelar
                  </Button>
                )}
              </Box>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={4}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Historial de ubicación
              </Typography>
              <Divider />
              {item.ubicaciones.length === 0 ? (
                <Typography color="text.secondary" sx={{ mt: 2 }}>
                  Todavía no hay registros de ubicación.
                </Typography>
              ) : (
                <List dense>
                  {item.ubicaciones.map((location) => (
                    <ListItem key={location.id} disableGutters>
                      <ListItemText
                        primary={`${location.momento === "INICIO" ? "Inicio" : "Fin"} · ${dateTime(location.registradoEn)}`}
                        secondary={`${getLocationVerificationLabel(location.estadoVerificacion, perimeterConfigured, location.latitud !== null && location.longitud !== null)}${location.precisionMetros != null ? ` · precisión ${location.precisionMetros} m` : ""}${location.excepcion ? ` · ${location.excepcion}` : ""}`}
                      />
                      {location.latitud !== null && location.longitud !== null && (
                        <LocationMapDialog
                          latitude={location.latitud}
                          longitude={location.longitud}
                          title={`${location.momento === "INICIO" ? "Inicio" : "Fin"} · ubicación registrada`}
                        />
                      )}
                      <Chip
                        size="small"
                        color={getLocationVerificationColor(location.estadoVerificacion)}
                        label={getLocationVerificationLabel(location.estadoVerificacion, perimeterConfigured, location.latitud !== null && location.longitud !== null)}
                      />
                    </ListItem>
                  ))}
                </List>
              )}
              {!perimeterConfigured && <Typography color="text.secondary" variant="body2" sx={{ mt: 2 }}>No hay perímetro configurado para este establecimiento; las ubicaciones quedan sin verificar.</Typography>}
            </CardContent>
          </Card>
          <Card sx={{ mt: 3 }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Evidencias
              </Typography>
              <Divider />
              {photoError && <Alert severity="error" sx={{ mt: 2 }}>{photoError}</Alert>}
              {photoPreviews.length > 0 && (
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mt: 2 }}>
                  {photoPreviews.map((preview) => (
                    <Box
                      key={preview.filename}
                      component="button"
                      type="button"
                      onClick={() => setSelectedPhoto(preview)}
                      aria-label="Ver fotografía de evidencia"
                      sx={{ border: 0, p: 0, background: "none", cursor: "pointer" }}
                    >
                      <Box component="img" src={preview.url} alt="Evidencia fotográfica" sx={{ width: 96, height: 96, objectFit: "cover", borderRadius: 1 }} />
                    </Box>
                  ))}
                </Box>
              )}
              {item.evidencias.length === 0 ? (
                <Typography color="text.secondary" sx={{ mt: 2 }}>
                  Sin evidencias registradas.
                </Typography>
              ) : (
                <List dense>
                  {item.evidencias.map((evidence) => (
                    <ListItem key={evidence.id} disableGutters>
                      <ListItemText
                        primary={`${evidence.tipo} · ${dateTime(evidence.creadoEn)}`}
                        secondary={evidence.descripcion || (evidence.tipo === "FOTO" ? "Fotografía adjunta" : "Evidencia adjunta")}
                      />
                    </ListItem>
                  ))}
                </List>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>
      <Dialog open={!!selectedPhoto} onClose={() => setSelectedPhoto(null)} maxWidth="md">
        <DialogTitle>Fotografía de evidencia</DialogTitle>
        <DialogContent>
          {selectedPhoto && <Box component="img" src={selectedPhoto.url} alt={`Evidencia ${selectedPhoto.filename}`} sx={{ maxWidth: "100%", display: "block" }} />}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelectedPhoto(null)}>Cerrar</Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={!!locationAction}
        onClose={() => setLocationAction(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {locationAction === "start"
            ? "Registrar inicio"
            : "Registrar finalización"}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            El backend exige coordenadas GPS o una excepción documentada. Los
            horarios se registran en el servidor.
          </Typography>
          {locationError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {locationError}
            </Alert>
          )}
          <Grid container spacing={2}>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Latitud"
                value={latitude}
                onChange={(event) => setLatitude(event.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Longitud"
                value={longitude}
                onChange={(event) => setLongitude(event.target.value)}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Precisión (m)"
                value={precision}
                onChange={(event) => setPrecision(event.target.value)}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                multiline
                minRows={2}
                label="Excepción de GPS"
                value={exception}
                onChange={(event) => setException(event.target.value)}
                helperText="Usá este campo si la web no tiene acceso a ubicación."
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setLocationAction(null)}>Cancelar</Button>
          <Button
            variant="contained"
            onClick={submitLocation}
            disabled={transition.isPending}
          >
            {transition.isPending ? "Guardando..." : "Registrar"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
