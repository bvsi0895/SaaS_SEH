import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { CheckCircleOutline, ErrorOutline, MarkEmailRead } from '@mui/icons-material';
import AuthLayout from '../../layouts/AuthLayout';
import { authApi } from '../../api/auth';

export default function VerifyEmailPage() {
  const [params] = useSearchParams();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Estamos validando tu enlace…');
  const requested = useRef(false);
  useEffect(() => {
    const token = params.get('token');
    if (requested.current) return;
    requested.current = true;
    if (!token) { setStatus('error'); setMessage('Falta el token de verificación.'); return; }
    authApi.verifyEmail(token).then((response) => { setStatus('success'); setMessage(response.message); }).catch((error: any) => { setStatus('error'); setMessage(error.response?.data?.message || 'El enlace no es válido o expiró.'); });
  }, [params]);
  return <AuthLayout><Stack spacing={2} alignItems="center" textAlign="center">{status === 'loading' && <MarkEmailRead sx={{ fontSize: 56, color: 'primary.main' }} />}{status === 'success' && <CheckCircleOutline sx={{ fontSize: 56, color: 'success.main' }} />}{status === 'error' && <ErrorOutline sx={{ fontSize: 56, color: 'error.main' }} />}<Typography variant="h5" fontWeight={700}>{status === 'loading' ? 'Verificando correo' : status === 'success' ? 'Correo confirmado' : 'No pudimos verificarlo'}</Typography>{status === 'error' ? <Alert severity="error">{message}</Alert> : <Typography color="text.secondary">{message}</Typography>}{status !== 'loading' && <Button component={RouterLink} to="/login" variant="contained">Ir a iniciar sesión</Button>}</Stack></AuthLayout>;
}
