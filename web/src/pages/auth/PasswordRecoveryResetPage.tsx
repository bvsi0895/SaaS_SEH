import { useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { ArrowBack, LockReset } from '@mui/icons-material';
import { Alert, Box, Button, Link, Stack, TextField, Typography } from '@mui/material';
import { authApi } from '../../api/auth';

type FormData = { password: string; passwordConfirmation: string };

export default function PasswordRecoveryResetPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { register, handleSubmit, watch, formState: { errors } } = useForm<FormData>();
  const password = watch('password');

  const onSubmit = async (data: FormData) => {
    setServerError(null);
    setSubmitting(true);
    try {
      await authApi.confirmPasswordReset(token, data.password, data.passwordConfirmation);
      setCompleted(true);
    } catch (error: any) {
      setServerError(error.response?.data?.message || 'El enlace de recuperación no es válido o expiró.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!token) return <Alert severity="error">El enlace de recuperación está incompleto o no es válido.</Alert>;

  return <Box>
    <Stack alignItems="center" spacing={1} sx={{ mb: 3 }}>
      <Box sx={{ width: 52, height: 52, borderRadius: 2, display: 'grid', placeItems: 'center', color: '#fff', backgroundColor: '#173f57' }}><LockReset /></Box>
      <Typography variant="h5" component="h2" textAlign="center" fontWeight={800} color="#10243b">Nueva contraseña</Typography>
      <Typography variant="body2" color="text.secondary" textAlign="center">Elegí una contraseña de al menos 8 caracteres.</Typography>
    </Stack>

    {completed ? <>
      <Alert severity="success">Contraseña actualizada. Las sesiones anteriores fueron invalidadas.</Alert>
      <Button fullWidth variant="contained" sx={{ mt: 3 }} onClick={() => navigate('/login', { replace: true })}>Ir a iniciar sesión</Button>
    </> : <>
      {serverError && <Alert severity="error" sx={{ mb: 2 }}>{serverError}</Alert>}
      <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <Stack spacing={2}>
          <TextField label="Nueva contraseña" type="password" fullWidth autoFocus autoComplete="new-password" error={!!errors.password} helperText={errors.password?.message || 'Mínimo 8 caracteres'} {...register('password', { required: 'Ingresá una contraseña', minLength: { value: 8, message: 'Usá al menos 8 caracteres' } })} />
          <TextField label="Repetir contraseña" type="password" fullWidth autoComplete="new-password" error={!!errors.passwordConfirmation} helperText={errors.passwordConfirmation?.message} {...register('passwordConfirmation', { required: 'Repetí la contraseña', validate: (value) => value === password || 'Las contraseñas no coinciden' })} />
          <Button type="submit" variant="contained" size="large" disabled={submitting} sx={{ py: 1.4, backgroundColor: '#173f57', '&:hover': { backgroundColor: '#10243b' } }}>{submitting ? 'Actualizando…' : 'Establecer contraseña'}</Button>
        </Stack>
      </Box>
    </>}

    <Box sx={{ mt: 3, textAlign: 'center' }}>
      <Link component={RouterLink} to="/login" underline="hover" variant="body2"><ArrowBack sx={{ fontSize: 16, verticalAlign: 'middle', mr: 0.5 }} />Volver a iniciar sesión</Link>
    </Box>
  </Box>;
}
