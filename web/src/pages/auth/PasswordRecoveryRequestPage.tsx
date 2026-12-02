import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { ArrowBack, Email, LockReset } from '@mui/icons-material';
import { Alert, Box, Button, InputAdornment, Link, Stack, TextField, Typography } from '@mui/material';
import { authApi } from '../../api/auth';

type FormData = { email: string };

export default function PasswordRecoveryRequestPage() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<FormData>();

  const onSubmit = async (data: FormData) => {
    setServerError(null);
    setSubmitting(true);
    try {
      await authApi.requestPasswordReset(data.email);
      setSent(true);
    } catch (error: any) {
      setServerError(error.response?.data?.message || 'No pudimos procesar la solicitud. Intentá nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return <Box>
    <Stack alignItems="center" spacing={1} sx={{ mb: 3 }}>
      <Box sx={{ width: 52, height: 52, borderRadius: 2, display: 'grid', placeItems: 'center', color: '#fff', backgroundColor: '#173f57' }}><LockReset /></Box>
      <Typography variant="h5" component="h2" textAlign="center" fontWeight={800} color="#10243b">Recuperar contraseña</Typography>
      <Typography variant="body2" color="text.secondary" textAlign="center">Te enviaremos un enlace seguro para restablecer el acceso.</Typography>
    </Stack>

    {sent ? <Alert severity="success" sx={{ mb: 2 }}>Si el correo corresponde a una cuenta activa, recibirás instrucciones para recuperar el acceso. Revisá también la carpeta de correo no deseado.</Alert> : <>
      {serverError && <Alert severity="error" sx={{ mb: 2 }}>{serverError}</Alert>}
      <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <Stack spacing={2}>
          <TextField label="Correo electrónico" type="email" fullWidth autoFocus autoComplete="email" error={!!errors.email} helperText={errors.email?.message} InputProps={{ startAdornment: <InputAdornment position="start"><Email color="action" /></InputAdornment> }} {...register('email', { required: 'Ingresá tu correo', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Ingresá un correo válido' } })} />
          <Button type="submit" variant="contained" size="large" disabled={submitting} sx={{ py: 1.4, backgroundColor: '#173f57', '&:hover': { backgroundColor: '#10243b' } }}>{submitting ? 'Enviando…' : 'Enviar enlace'}</Button>
        </Stack>
      </Box>
    </>}

    <Box sx={{ mt: 3, textAlign: 'center' }}>
      <Link component={RouterLink} to="/login" underline="hover" variant="body2"><ArrowBack sx={{ fontSize: 16, verticalAlign: 'middle', mr: 0.5 }} />Volver a iniciar sesión</Link>
    </Box>
  </Box>;
}
