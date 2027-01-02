import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Box,
  Button,
  Card,
  CardContent,
  Grid,
  MenuItem,
  TextField,
  Typography,
  IconButton,
  Tooltip,
} from "@mui/material";
import {
  DataGrid,
  type GridColDef,
  type GridRenderCellParams,
} from "@mui/x-data-grid";
import { Visibility as ViewIcon } from "@mui/icons-material";
import PageHeader from "../../components/common/PageHeader";
import StatusChip from "../../components/common/StatusChip";
import { actividadesApi } from "../../api/actividades";
import { authApi } from "../../api/auth";
import { usuariosApi } from "../../api/usuarios";
import { useAuth } from "../../contexts/AuthContext";
import { operationalDateRange } from "../../utils/operationalDates";
import type {
  ActividadTecnica,
  EstadoActividadTecnica,
  TipoActividadTecnica,
} from "../../types";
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
const sourceLabels = {
  WEB: "Web",
  MOVIL: "Celular",
  MOVIL_OFFLINE: "Celular sin conexión",
  API: "API",
};
const displayDate = (value?: string | null) =>
  formatOperationalDateTime(value);

export default function ActividadesPage() {
  const navigate = useNavigate();
  const { user, activeContextId, contextos, selectContext } = useAuth();
  const [estado, setEstado] = useState<EstadoActividadTecnica | "">("");
  const [tipo, setTipo] = useState<TipoActividadTecnica | "">("");
  const [tecnicoId, setTecnicoId] = useState("");
  const [establecimientoId, setEstablecimientoId] = useState("");
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [filtersContextId, setFiltersContextId] = useState(activeContextId);
  const isTechnician = user?.rol === "TECNICO";

  useEffect(() => {
    setFiltersContextId(activeContextId);
    setEstado("");
    setTipo("");
    setTecnicoId(isTechnician ? user?.id || "" : "");
    setEstablecimientoId("");
    setFechaDesde("");
    setFechaHasta("");
  }, [activeContextId, isTechnician, user?.id]);

  const establishments = useQuery({
    queryKey: ["establecimientos", "actividades", activeContextId],
    queryFn: authApi.getEstablishments,
    enabled: !!activeContextId,
  });

  const technicians = useQuery({
    queryKey: ["usuarios", "responsables-operativos", activeContextId, user?.id, user?.rol, establecimientoId],
    queryFn: () => usuariosApi.getResponsablesOperativos(establecimientoId || undefined),
    enabled: !!activeContextId && !isTechnician,
  });
  const activities = useQuery({
    queryKey: [
      "actividades-tecnicas",
      activeContextId,
      user?.id,
      user?.rol,
      estado,
      tipo,
      tecnicoId,
      establecimientoId,
      fechaDesde,
      fechaHasta,
      filtersContextId,
    ],
    queryFn: () => {
      const range = operationalDateRange(fechaDesde, fechaHasta);
      return actividadesApi.list({
        estado: estado || undefined,
        tipo: tipo || undefined,
        tecnicoId: isTechnician ? user?.id : tecnicoId || undefined,
        establecimientoId: establecimientoId || undefined,
        ...range,
      });
    },
    enabled: !!activeContextId && filtersContextId === activeContextId,
  });

  const clearFilters = () => {
    setEstado("");
    setTipo("");
    setTecnicoId(isTechnician ? user?.id || "" : "");
    setEstablecimientoId("");
    setFechaDesde("");
    setFechaHasta("");
  };
  const personName = (row: ActividadTecnica["tecnico"]) =>
    row ? `${row.nombre} ${row.apellido}` : "-";
  const columns: GridColDef[] = [
    {
      field: "tipo",
      headerName: "Actividad",
      minWidth: 190,
      flex: 1,
      valueGetter: (params) =>
        typeLabels[params.row.tipo as TipoActividadTecnica] || params.row.tipo,
    },
    {
      field: "establecimiento",
      headerName: "Establecimiento",
      minWidth: 170,
      flex: 1,
      valueGetter: (params) => params.row.establecimiento?.nombre || "-",
    },
    {
      field: "tecnico",
       headerName: "Profesional responsable",
      minWidth: 170,
      flex: 1,
      valueGetter: (params) => personName(params.row.tecnico),
    },
    {
      field: "fechaProgramada",
      headerName: "Programada",
      minWidth: 150,
      valueGetter: (params) => displayDate(params.row.fechaProgramada),
    },
    {
      field: "inicio",
      headerName: "Inicio",
      minWidth: 150,
      valueGetter: (params) => displayDate(params.row.inicio),
    },
    {
      field: "fin",
      headerName: "Finalización",
      minWidth: 150,
      valueGetter: (params) => displayDate(params.row.fin),
    },
    {
      field: "fuenteRegistro",
      headerName: "Origen",
      minWidth: 130,
      valueGetter: (params) =>
        sourceLabels[params.row.fuenteRegistro as keyof typeof sourceLabels] ||
        params.row.fuenteRegistro,
    },
    {
      field: "estado",
      headerName: "Estado",
      width: 130,
      renderCell: (params: GridRenderCellParams) => (
        <StatusChip status={params.value} />
      ),
    },
    {
      field: "acciones",
      headerName: "Acciones",
      width: 90,
      sortable: false,
      renderCell: (params: GridRenderCellParams<ActividadTecnica>) => (
        <Tooltip title="Ver detalle e historial">
          <IconButton
            size="small"
            onClick={() => navigate(`/actividades/${params.row.id}`)}
          >
            <ViewIcon />
          </IconButton>
        </Tooltip>
      ),
    },
  ];

  return (
    <Box>
      <PageHeader
        title="Visitas y actividades técnicas"
        subtitle={
          isTechnician
            ? "Actividades asignadas a tu usuario"
            : "Programación e historial del contexto autorizado"
        }
        action={
          !isTechnician
            ? {
                label: "Programar visita",
                onClick: () => navigate("/actividades/nueva"),
                icon: "add",
              }
            : undefined
        }
      />
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Grid container spacing={2} alignItems="center">
            {contextos.length > 1 && (
              <Grid item xs={12} md={4}>
                <TextField
                  fullWidth
                  select
                  label="Empresa"
                  value={activeContextId || ""}
                  onChange={(event) => void selectContext(event.target.value)}
                >
                  <MenuItem value="">Seleccioná una empresa</MenuItem>
                  {contextos.map((context) => (
                    <MenuItem
                      key={context.organizacionEmpresaId}
                      value={context.organizacionEmpresaId}
                    >
                      {context.empresaNombre || context.empresaId}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
            )}
            <Grid item xs={12} md={4}>
              <TextField
                fullWidth
                select
                label="Establecimiento"
                value={establecimientoId}
                onChange={(event) => { setEstablecimientoId(event.target.value); setTecnicoId(isTechnician ? user?.id || "" : ""); }}
                disabled={establishments.isLoading}
              >
                <MenuItem value="">Todos</MenuItem>
                {establishments.data?.map((item) => (
                    <MenuItem key={item.id} value={item.id}>
                      {item.nombre}
                      {item.codigo ? ` · ${item.codigo}` : ""}
                    </MenuItem>
                  ))}
              </TextField>
            </Grid>
            {!isTechnician && (
              <Grid item xs={12} md={4}>
                <TextField
                  fullWidth
                  select
                  label="Profesional responsable"
                  value={tecnicoId}
                  onChange={(event) => setTecnicoId(event.target.value)}
                >
                  <MenuItem value="">Todos</MenuItem>
                  {technicians.data
                     ?.filter((item) => item.activo && ["TECNICO", "SUPERVISOR", "ADMIN_EMPRESA"].includes(item.rol))
                    .map((item) => (
                      <MenuItem key={item.id} value={item.id}>
                        {item.nombre} {item.apellido}
                      </MenuItem>
                    ))}
                </TextField>
              </Grid>
            )}
            <Grid item xs={12} md={3}>
              <TextField
                fullWidth
                select
                label="Estado"
                value={estado}
                onChange={(event) =>
                  setEstado(event.target.value as EstadoActividadTecnica | "")
                }
              >
                <MenuItem value="">Todos</MenuItem>
                <MenuItem value="PROGRAMADA">Programada</MenuItem>
                <MenuItem value="EN_CURSO">En curso</MenuItem>
                <MenuItem value="FINALIZADA">Finalizada</MenuItem>
                <MenuItem value="CANCELADA">Cancelada</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                fullWidth
                select
                label="Tipo"
                value={tipo}
                onChange={(event) =>
                  setTipo(event.target.value as TipoActividadTecnica | "")
                }
              >
                <MenuItem value="">Todos</MenuItem>
                {Object.entries(typeLabels).map(([value, label]) => (
                  <MenuItem key={value} value={value}>
                    {label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                fullWidth
                type="date"
                label="Desde"
                value={fechaDesde}
                onChange={(event) => setFechaDesde(event.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                fullWidth
                type="date"
                label="Hasta"
                value={fechaHasta}
                onChange={(event) => setFechaHasta(event.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12}>
              <Button onClick={clearFilters}>Limpiar filtros</Button>
            </Grid>
          </Grid>
        </CardContent>
      </Card>
      <Card>
        <DataGrid
          rows={activities.data || []}
          columns={columns}
          loading={activities.isLoading}
          getRowId={(row) => row.id}
          autoHeight
          pageSizeOptions={[10, 25, 50]}
          initialState={{ pagination: { paginationModel: { pageSize: 10 } } }}
          disableRowSelectionOnClick
          sx={{
            border: "none",
            "& .MuiDataGrid-cell:focus": { outline: "none" },
          }}
        />
      </Card>
      {!activities.isLoading && activities.data?.length === 0 && (
        <Typography color="text.secondary" sx={{ mt: 2 }}>
          No hay actividades para los filtros seleccionados.
        </Typography>
      )}
    </Box>
  );
}
