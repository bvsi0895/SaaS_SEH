import { useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import {
  Alert, Box, Button, Checkbox, Container, FormControlLabel, Grid,
  Link, Stack, TextField, Typography,
} from '@mui/material';
import { ArrowForward, Business, CheckCircleOutline, Lock, MailOutline, ShieldOutlined } from '@mui/icons-material';
import { authApi, type RegisterConsultoraInput } from '../../api/auth';

interface FormData extends RegisterConsultoraInput {
  confirmPassword: string;
}

const inputSx = { '& .MuiOutlinedInput-root': { backgroundColor: '#fff' } };

export default function RegisterConsultoraPage() {
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const { register, handleSubmit, watch, formState: { errors } } = useForm<FormData>({
    defaultValues: { aceptaTerminos: false, aceptaPrivacidad: false },
  });
  const password = watch('password');

  const onSubmit = async (data: FormData) => {
    setServerError(null);
    setSubmitting(true);
    try {
      const { confirmPassword, ...formData } = data;
      const payload: RegisterConsultoraInput = {
        ...formData,
        passwordConfirmation: confirmPassword,
      };
      await authApi.registerConsultora(payload);
      navigate('/registro-consultora/pendiente', { replace: true, state: { email: data.email } });
    } catch (error: any) {
      setServerError(error.response?.data?.message || 'No pudimos completar el registro. Revisá los datos e intentá nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return <Box sx={{ minHeight: '100vh', background: 'linear-gradient(135deg, #10243b 0%, #173f57 58%, #d8913d 160%)', py: { xs: 2, md: 6 } }}>
    <Container maxWidth="lg">
      <Grid container sx={{ minHeight: { md: 720 }, borderRadius: 4, overflow: 'hidden', boxShadow: '0 24px 80px rgba(4, 17, 30, .32)' }}>
        <Grid item xs={12} md={5} sx={{ display: { xs: 'none', md: 'flex' }, color: '#fff', p: 6, flexDirection: 'column', justifyContent: 'space-between', background: 'linear-gradient(160deg, rgba(12, 31, 50, .98), rgba(20, 66, 85, .95))' }}>
          <Box>
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 8 }}>
              <Box sx={{ width: 44, height: 44, borderRadius: 2, display: 'grid', placeItems: 'center', backgroundColor: '#e4a14b' }}><ShieldOutlined /></Box>
              <Box><Typography variant="h6" fontWeight={800}>SEH</Typography><Typography variant="caption" sx={{ opacity: .72 }}>Seguridad e Higiene</Typography></Box>
            </Stack>
            <Typography variant="h2" sx={{ fontWeight: 800, lineHeight: 1.05, letterSpacing: '-.04em', mb: 3 }}>Tu consultora, lista para trabajar.</Typography>
            <Typography sx={{ color: 'rgba(255,255,255,.76)', fontSize: '1.1rem', lineHeight: 1.7 }}>Organizá inspecciones, hallazgos y acciones correctivas en un espacio propio, con una demo real de 15 días.</Typography>
          </Box>
          <Stack spacing={2.5}>
            {['Un tenant independiente desde el primer minuto', 'Acceso seguro luego de verificar tu correo', 'Sin tarjeta y sin intervención administrativa'].map((item) => <Stack direction="row" spacing={1.5} alignItems="center" key={item}><CheckCircleOutline sx={{ color: '#e4a14b' }} /><Typography sx={{ color: 'rgba(255,255,255,.82)' }}>{item}</Typography></Stack>)}
          </Stack>
        </Grid>
        <Grid item xs={12} md={7} sx={{ backgroundColor: '#f7f8f5', p: { xs: 2, sm: 4, md: 6 } }}>
          <Box sx={{ maxWidth: 620, mx: 'auto' }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ display: { md: 'none' }, mb: 3 }}><Business color="primary" /><Typography fontWeight={800}>SEH · Registro de consultora</Typography></Stack>
            <Typography variant="overline" sx={{ color: '#b06d27', letterSpacing: '.14em', fontWeight: 800 }}>Comenzá sin fricción</Typography>
            <Typography variant="h3" sx={{ fontWeight: 800, letterSpacing: '-.04em', color: '#10243b', mb: 1 }}>Crear consultora</Typography>
            <Typography color="text.secondary" sx={{ mb: 3 }}>Completá los datos del equipo responsable. Te enviaremos un enlace para activar el acceso.</Typography>
            {serverError && <Alert severity="error" sx={{ mb: 2 }}>{serverError}</Alert>}
            <Box component="form" onSubmit={handleSubmit(onSubmit)} noValidate>
              <Stack spacing={2}>
                <TextField label="Nombre de la consultora" fullWidth sx={inputSx} error={!!errors.nombreConsultora} helperText={errors.nombreConsultora?.message} {...register('nombreConsultora', { required: 'Ingresá el nombre de la consultora', minLength: { value: 2, message: 'Usá al menos 2 caracteres' } })} />
                <Grid container spacing={2}><Grid item xs={12} sm={6}><TextField label="Nombre" fullWidth sx={inputSx} error={!!errors.nombre} helperText={errors.nombre?.message} {...register('nombre', { required: 'Ingresá tu nombre' })} /></Grid><Grid item xs={12} sm={6}><TextField label="Apellido" fullWidth sx={inputSx} error={!!errors.apellido} helperText={errors.apellido?.message} {...register('apellido', { required: 'Ingresá tu apellido' })} /></Grid></Grid>
                <TextField label="Correo electrónico" type="email" fullWidth sx={inputSx} error={!!errors.email} helperText={errors.email?.message} InputProps={{ startAdornment: <MailOutline color="action" sx={{ mr: 1 }} /> }} {...register('email', { required: 'Ingresá un correo', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Ingresá un correo válido' } })} />
                <Grid container spacing={2}><Grid item xs={12} sm={6}><TextField label="Contraseña" type="password" fullWidth sx={inputSx} error={!!errors.password} helperText={errors.password?.message || 'Mínimo 8 caracteres'} InputProps={{ startAdornment: <Lock color="action" sx={{ mr: 1 }} /> }} {...register('password', { required: 'Ingresá una contraseña', minLength: { value: 8, message: 'Usá al menos 8 caracteres' } })} /></Grid><Grid item xs={12} sm={6}><TextField label="Repetir contraseña" type="password" fullWidth sx={inputSx} error={!!errors.confirmPassword} helperText={errors.confirmPassword?.message} {...register('confirmPassword', { required: 'Repetí la contraseña', validate: (value) => value === password || 'Las contraseñas no coinciden' })} /></Grid></Grid>
                <Stack spacing={0.5} sx={{ pt: 1 }}>
                  <FormControlLabel control={<Checkbox {...register('aceptaTerminos', { required: 'Aceptá los términos' })} />} label={<Typography variant="body2">Acepto los <Link component={RouterLink} to="/terminos" target="_blank" rel="noopener noreferrer" underline="hover">términos y condiciones</Link>.</Typography>} />
                  {errors.aceptaTerminos && <Typography variant="caption" color="error">{errors.aceptaTerminos.message}</Typography>}
                  <FormControlLabel control={<Checkbox {...register('aceptaPrivacidad', { required: 'Aceptá la política de privacidad' })} />} label={<Typography variant="body2">Acepto la <Link component={RouterLink} to="/privacidad" target="_blank" rel="noopener noreferrer">política de privacidad</Link>.</Typography>} />
                  {errors.aceptaPrivacidad && <Typography variant="caption" color="error">{errors.aceptaPrivacidad.message}</Typography>}
                </Stack>
                <Button type="submit" variant="contained" size="large" disabled={submitting} endIcon={<ArrowForward />} sx={{ py: 1.5, backgroundColor: '#173f57', '&:hover': { backgroundColor: '#10243b' } }}>{submitting ? 'Creando espacio…' : 'Crear consultora'}</Button>
              </Stack>
            </Box>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 3, textAlign: 'center' }}>¿Ya tenés una cuenta? <Link component={RouterLink} to="/login">Iniciá sesión</Link></Typography>
          </Box>
        </Grid>
      </Grid>
    </Container>
  </Box>;
}
