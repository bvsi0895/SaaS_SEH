import { useState } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import { MailOutline, Refresh } from '@mui/icons-material';
import AuthLayout from '../../layouts/AuthLayout';
import { authApi } from '../../api/auth';

export default function PendingVerificationPage() {
  const location = useLocation();
  const [email, setEmail] = useState((location.state as { email?: string } | null)?.email || '');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const resend = async () => {
    setError(null); setMessage(null); setSending(true);
    try { setMessage((await authApi.resendVerification(email)).message); } catch (err: any) { setError(err.response?.data?.message || 'No pudimos reenviar el correo. Intentá más tarde.'); } finally { setSending(false); }
  };
  return <AuthLayout><Stack spacing={2} alignItems="center" textAlign="center"><MailOutline sx={{ fontSize: 56, color: 'primary.main' }} /><Typography variant="h5" fontWeight={700}>Revisá tu correo</Typography><Typography color="text.secondary">Te enviamos un enlace de verificación. Tu consultora y su demo ya están reservadas, pero el acceso se habilita después de confirmar el correo.</Typography>{message && <Alert severity="success" sx={{ width: '100%' }}>{message}</Alert>}{error && <Alert severity="error" sx={{ width: '100%' }}>{error}</Alert>}<TextField label="Correo electrónico" type="email" fullWidth value={email} onChange={(event) => setEmail(event.target.value)} /><Button variant="outlined" startIcon={<Refresh />} onClick={resend} disabled={sending || !email}>{sending ? 'Enviando…' : 'Reenviar verificación'}</Button><Button component={RouterLink} to="/login" variant="text">Volver al inicio de sesión</Button></Stack></AuthLayout>;
}
