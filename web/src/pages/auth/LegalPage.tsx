import { Link as RouterLink } from 'react-router-dom';
import { Alert, Box, Button, Container, Paper, Stack, Typography } from '@mui/material';

interface LegalPageProps {
  title: string;
  version: string;
  children: React.ReactNode;
}

export default function LegalPage({ title, version, children }: LegalPageProps) {
  return <Box sx={{ minHeight: '100vh', backgroundColor: '#f4f7f6', py: { xs: 3, md: 7 } }}>
    <Container maxWidth="md">
      <Paper component="main" elevation={2} sx={{ p: { xs: 3, md: 6 }, borderRadius: 3 }}>
        <Stack spacing={3}>
          <Box>
            <Typography variant="overline" color="primary">SEH · Documento informativo</Typography>
            <Typography component="h1" variant="h3" sx={{ fontWeight: 800, color: '#10243b' }}>{title}</Typography>
            <Typography color="text.secondary">Versión {version}</Typography>
          </Box>
          <Alert severity="warning"><strong>Contenido preliminar.</strong> Este documento debe ser revisado y aprobado por asesoría jurídica antes de su publicación definitiva.</Alert>
          <Box sx={{ '& h2': { mt: 3, mb: 1, color: '#173f57' }, '& p': { lineHeight: 1.75 }, '& li': { mb: 1, lineHeight: 1.6 } }}>{children}</Box>
          <Button component={RouterLink} to="/registrar-consultora" variant="contained" sx={{ alignSelf: 'flex-start' }}>Volver al registro</Button>
        </Stack>
      </Paper>
    </Container>
  </Box>;
}
