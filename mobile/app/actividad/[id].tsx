import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { actividadesApi } from '../../src/api/actividades';
import { captureActivityLocation } from '../../src/api/location';
import Button from '../../src/components/Button';
import Card from '../../src/components/Card';
import Input from '../../src/components/Input';
import Loading from '../../src/components/Loading';
import StatusBadge from '../../src/components/StatusBadge';
import { colors, fontSize, spacing } from '../../src/constants/theme';

export default function ActividadDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [evidenceReference, setEvidenceReference] = useState('');
  const [evidenceDescription, setEvidenceDescription] = useState('');
  const query = useQuery({ queryKey: ['actividad-tecnica', id], queryFn: () => actividadesApi.getById(id!), enabled: !!id });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['actividad-tecnica', id] });
    queryClient.invalidateQueries({ queryKey: ['actividades-tecnicas'] });
  };
  const action = useMutation({
    mutationFn: async (operation: 'start' | 'finish' | 'cancel') => {
      if (operation === 'cancel') return actividadesApi.cancel(id!);
      const location = await captureActivityLocation();
      return operation === 'start' ? actividadesApi.start(id!, location) : actividadesApi.finish(id!, location);
    },
    onSuccess: refresh,
    onError: (error: any) => Alert.alert('Error', error.response?.data?.message || 'No se pudo actualizar la actividad'),
  });
  const evidence = useMutation({
    mutationFn: () => actividadesApi.addEvidence(id!, {
      tipo: 'FOTO',
      referencia: evidenceReference.trim(),
      descripcion: evidenceDescription.trim() || undefined,
    }),
    onSuccess: () => { setEvidenceReference(''); setEvidenceDescription(''); refresh(); },
    onError: (error: any) => Alert.alert('Error', error.response?.data?.message || 'La referencia no es válida'),
  });

  if (query.isLoading) return <Loading fullScreen message="Cargando actividad..." />;
  if (!query.data) return <View style={styles.empty}><Text>Actividad no encontrada</Text></View>;
  const activity = query.data;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Card>
        <View style={styles.header}><Text style={styles.title}>{activity.tipo}</Text><StatusBadge status={activity.estado} /></View>
        <Text style={styles.secondary}>{activity.establecimiento?.nombre || 'Establecimiento'}</Text>
        {!!activity.descripcion && <Text style={styles.description}>{activity.descripcion}</Text>}
        {!!activity.fechaProgramada && <Text style={styles.secondary}>Programada: {new Date(activity.fechaProgramada).toLocaleString()}</Text>}
      </Card>

      <View style={styles.actions}>
        {activity.estado === 'PROGRAMADA' && <Button title="Iniciar visita" onPress={() => action.mutate('start')} loading={action.isPending} />}
        {activity.estado === 'EN_CURSO' && <Button title="Finalizar visita" onPress={() => action.mutate('finish')} loading={action.isPending} />}
        {(activity.estado === 'PROGRAMADA' || activity.estado === 'EN_CURSO') && (
          <Button title="Cancelar" variant="danger" onPress={() => action.mutate('cancel')} loading={action.isPending} />
        )}
      </View>

      <Card style={styles.evidenceCard}>
        <Text style={styles.sectionTitle}>Evidencia fotográfica autorizada</Text>
        <Text style={styles.help}>El backend acepta referencias internas emitidas por un mecanismo de carga autorizado.</Text>
        <Input label="Referencia interna" value={evidenceReference} onChangeText={setEvidenceReference} placeholder="/uploads/... o /api/..." autoCapitalize="none" />
        <Input label="Descripción (opcional)" value={evidenceDescription} onChangeText={setEvidenceDescription} placeholder="Qué documenta la evidencia" />
        <Button title="Registrar referencia" onPress={() => evidence.mutate()} loading={evidence.isPending} disabled={!evidenceReference.trim()} />
      </Card>

      {!!activity.evidencias?.length && <Card><Text style={styles.sectionTitle}>Evidencias registradas</Text>{activity.evidencias.map((item) => <Text key={item.id} style={styles.evidenceItem}>{item.tipo}: {item.referencia}</Text>)}</Card>}
      <Button title="Volver a visitas" variant="outline" onPress={() => router.back()} style={styles.back} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, color: colors.text, fontSize: fontSize.xl, fontWeight: '700' },
  secondary: { color: colors.textSecondary, marginTop: spacing.sm },
  description: { color: colors.text, marginTop: spacing.md },
  actions: { gap: spacing.sm },
  evidenceCard: { marginTop: spacing.sm },
  sectionTitle: { color: colors.text, fontSize: fontSize.md, fontWeight: '600', marginBottom: spacing.sm },
  help: { color: colors.textSecondary, marginBottom: spacing.md },
  evidenceItem: { color: colors.text, paddingVertical: spacing.xs },
  back: { marginTop: spacing.sm },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
