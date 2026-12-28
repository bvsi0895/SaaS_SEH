import { useState } from 'react';
import { Close as CloseIcon, LocationOn as LocationOnIcon } from '@mui/icons-material';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Tooltip,
} from '@mui/material';
import LocationMap from './LocationMap';

interface LocationMapDialogProps {
  latitude?: number | null;
  longitude?: number | null;
  title?: string;
  label?: string;
}

export default function LocationMapDialog({
  latitude,
  longitude,
  title = 'Ubicación registrada',
  label = 'Ver ubicación GPS',
}: LocationMapDialogProps) {
  const [open, setOpen] = useState(false);
  if (latitude == null || longitude == null) return null;

  return (
    <>
      <Tooltip title={label}>
        <IconButton
          color="primary"
          aria-label={label}
          onClick={() => setOpen(true)}
          size="small"
        >
          <LocationOnIcon />
        </IconButton>
      </Tooltip>
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="md" aria-labelledby="location-map-dialog-title">
        <DialogTitle id="location-map-dialog-title" sx={{ pr: 6 }}>
          {title}
          <IconButton
            aria-label="Cerrar mapa"
            onClick={() => setOpen(false)}
            sx={{ position: 'absolute', right: 8, top: 8 }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <LocationMap latitude={latitude} longitude={longitude} title={title} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cerrar</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
