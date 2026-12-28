import { Box, Typography } from '@mui/material';

export default function LocationMap({ latitude, longitude, title = 'Ubicación registrada' }: { latitude?: number | null; longitude?: number | null; title?: string }) {
  if (latitude == null || longitude == null) return null;
  const delta = 0.003;
  const bbox = `${longitude - delta},${latitude - delta},${longitude + delta},${latitude + delta}`;
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${encodeURIComponent(`${latitude},${longitude}`)}`;
  return <Box sx={{ mt: 2 }}>
    <Typography variant="caption" color="text.secondary">{title}</Typography>
    <Box component="iframe" title={title} src={src} loading="lazy" sx={{ display: 'block', width: '100%', height: 220, mt: 0.5, border: 1, borderColor: 'divider', borderRadius: 1 }} />
  </Box>;
}
