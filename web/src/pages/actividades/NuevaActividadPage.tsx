import { useEffect, useState } from "react";
import { serializeOperationalDateTime } from "../../utils/operationalDates";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Grid,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material";
import PageHeader from "../../components/common/PageHeader";
import {
  actividadesApi,
  type CreateActividadTecnicaDto,
} from "../../api/actividades";
import { authApi } from "../../api/auth";
import { usuariosApi } from "../../api/usuarios";
import { useAuth } from "../../contexts/AuthContext";
import { useSnackbar } from "../../contexts/SnackbarContext";
import type { TipoActividadTecnica } from "../../types";

const activityTypes: Array<{ value: TipoActividadTecnica; label: string }> = [
  { value: "INSPECCION", label: "Inspección" },
  { value: "CAPACITACION", label: "Capacitación" },
  { value: "INVESTIGACION_ACCIDENTE", label: "Investigación de accidente" },
  { value: "SEGUIMIENTO", label: "Seguimiento" },
  { value: "SIMULACRO", label: "Simulacro" },
  { value: "RELEVAMIENTO", label: "Relevamiento" },
  { value: "REUNION", label: "Reunión" },
  { value: "OTRA", label: "Otra" },
];

export default function NuevaActividadPage() {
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
  const [form, setForm] = useState({
    tipo: "RELEVAMIENTO" as TipoActividadTecnica,
    establecimientoId: "",
    tecnicoId: "",
    fechaProgramada: "",
    responsableSectorNombre: "",
    responsableSectorCargo: "",
    descripcion: "",
    observaciones: "",
  });
  const [error, setError] = useState<string | null>(null);

  const establishments = useQuery({
    queryKey: ["establecimientos", "actividades", activeContextId, user?.id],
    queryFn: authApi.getEstablishments,
    enabled: !!activeContextId,
  });
  const technicians = useQuery({
    queryKey: ["usuarios", "responsables-operativos", activeContextId, user?.id, user?.rol, form.establecimientoId],
    queryFn: () => usuariosApi.getResponsablesOperativos(form.establecimientoId),
    enabled: !!activeContextId && !!form.establecimientoId && user?.rol !== "TECNICO",
  });

  useEffect(() => {
    setForm((current) => ({ ...current, establecimientoId: "", tecnicoId: "" }));
    setError(null);
  }, [activeContextId, user?.id, user?.rol]);

  const eligibleProfessionals = (technicians.data ?? []).filter(
    (item) => item.activo && ["TECNICO", "SUPERVISOR", "ADMIN_EMPRESA"].includes(item.rol),
  );
  const ownTechnician = user?.rol === "TECNICO";
  const responsibleAuthorized = !!form.establecimientoId && (
    ownTechnician
      ? form.tecnicoId === user?.id
      : eligibleProfessionals.some((item) => item.id === form.tecnicoId)
  );

  const createMutation = useMutation({
    mutationFn: (data: CreateActividadTecnicaDto) =>
      actividadesApi.create(data),
    onSuccess: (activity) => {
      queryClient.invalidateQueries({
        queryKey: activityKey,
      });
      queryClient.setQueryData(
        [...activityKey, activity.id],
        activity,
      );
      showSuccess("Visita programada y profesional asignado");
      navigate(`/actividades/${activity.id}`);
    },
    onError: (requestError: any) => {
      const message = requestError.response?.data?.message;
      setError(
        Array.isArray(message)
          ? message.join(". ")
          : message || "No se pudo programar la visita",
      );
      showError("No se pudo programar la visita");
    },
  });

  const update = (field: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [field]: value }));
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!responsibleAuthorized) {
      setError("Seleccioná el establecimiento y el profesional responsable.");
      return;
    }
    createMutation.mutate({
      tipo: form.tipo,
      establecimientoId: form.establecimientoId,
      tecnicoId: form.tecnicoId,
      ...(form.fechaProgramada
        ? { fechaProgramada: serializeOperationalDateTime(form.fechaProgramada) }
        : {}),
      ...(form.responsableSectorNombre.trim()
        ? { responsableSectorNombre: form.responsableSectorNombre.trim() }
        : {}),
      ...(form.responsableSectorCargo.trim()
        ? { responsableSectorCargo: form.responsableSectorCargo.trim() }
        : {}),
      ...(form.descripcion.trim()
        ? { descripcion: form.descripcion.trim() }
        : {}),
      ...(form.observaciones.trim()
        ? { observaciones: form.observaciones.trim() }
        : {}),
      fuenteRegistro: "WEB",
    });
  };

  return (
    <Box>
      <PageHeader
        title="Programar visita técnica"
        subtitle="Asigná la actividad al profesional autorizado del establecimiento"
        breadcrumbs={[
          { label: "Visitas y actividades", path: "/actividades" },
          { label: "Nueva visita" },
        ]}
        action={{
          label: "Volver",
          onClick: () => navigate("/actividades"),
          icon: "back",
        }}
      />
      <Card>
        <CardContent>
          <Box component="form" onSubmit={submit}>
            {error && (
              <Alert severity="error" sx={{ mb: 3 }}>
                {error}
              </Alert>
            )}
            <Grid container spacing={3}>
              <Grid item xs={12}>
                <Typography variant="h6">Datos de la visita</Typography>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  select
                  required
                  label="Tipo de actividad"
                  value={form.tipo}
                  onChange={(event) => update("tipo", event.target.value)}
                >
                  {activityTypes.map((type) => (
                    <MenuItem key={type.value} value={type.value}>
                      {type.label}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  select
                  required
                  label="Establecimiento"
                  value={form.establecimientoId}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, establecimientoId: event.target.value, tecnicoId: ownTechnician ? user?.id || "" : "" }))
                  }
                  disabled={establishments.isLoading}
                >
                  {establishments.data?.map((item) => (
                      <MenuItem key={item.id} value={item.id}>
                        {item.nombre}
                        {item.codigo ? ` · ${item.codigo}` : ""}
                      </MenuItem>
                    ))}
                </TextField>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  select
                  required
                  label="Profesional responsable"
                  value={form.tecnicoId}
                  onChange={(event) => update("tecnicoId", event.target.value)}
                  disabled={!form.establecimientoId || (!ownTechnician && (technicians.isFetching || technicians.isError))}
                >
                  {user?.rol === "TECNICO" && user && (
                    <MenuItem value={user.id}>
                      {user.nombre} {user.apellido} (yo)
                    </MenuItem>
                  )}
                  {eligibleProfessionals.map((item) => (
                      <MenuItem key={item.id} value={item.id}>
                        {item.nombre} {item.apellido}{item.id === user?.id ? " (yo)" : ""}
                      </MenuItem>
                    ))}
                </TextField>
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  type="datetime-local"
                  label="Fecha y hora programada"
                  value={form.fechaProgramada}
                  onChange={(event) =>
                    update("fechaProgramada", event.target.value)
                  }
                  InputLabelProps={{ shrink: true }}
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Responsable del sector"
                  value={form.responsableSectorNombre}
                  onChange={(event) =>
                    update("responsableSectorNombre", event.target.value)
                  }
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Cargo"
                  value={form.responsableSectorCargo}
                  onChange={(event) =>
                    update("responsableSectorCargo", event.target.value)
                  }
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  multiline
                  minRows={3}
                  label="Descripción"
                  value={form.descripcion}
                  onChange={(event) =>
                    update("descripcion", event.target.value)
                  }
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  multiline
                  minRows={3}
                  label="Observaciones"
                  value={form.observaciones}
                  onChange={(event) =>
                    update("observaciones", event.target.value)
                  }
                />
              </Grid>
              <Grid
                item
                xs={12}
                sx={{ display: "flex", justifyContent: "flex-end", gap: 2 }}
              >
                <Button
                  variant="outlined"
                  onClick={() => navigate("/actividades")}
                  disabled={createMutation.isPending}
                >
                  Cancelar
                </Button>
                <Button
                  variant="contained"
                  type="submit"
                  disabled={createMutation.isPending}
                >
                  {createMutation.isPending
                    ? "Guardando..."
                    : "Programar visita"}
                </Button>
              </Grid>
            </Grid>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
}
