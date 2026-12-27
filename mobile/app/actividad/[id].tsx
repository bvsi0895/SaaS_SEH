import { useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { actividadesApi } from '../../src/api/actividades';
import { captureActivityLocation } from '../../src/api/location';
import Button from '../../src/components/Button';
import Card from '../../src/components/Card';
import Input from '../../src/components/Input';
import Loading from '../../src/components/Loading';
import StatusBadge from '../../src/components/StatusBadge';
import { colors, fontSize, spacing } from '../../src/constants/theme';
import { formatScheduledDate } from '../../src/domain/mobileBehaviors';

export default function ActividadDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [evidenceReference, setEvidenceReference] = useState('');
  const [evidenceDescription, setEvidenceDescription] = useState('');
  const [capturedEvidenceUri, setCapturedEvidenceUri] = useState<string | null>(null);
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

  const captureEvidence = async (source: 'camera' | 'gallery') => {
    const permission = source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permiso requerido', source === 'camera' ? 'Necesitamos acceso a la cámara' : 'Necesitamos acceso a la galería');
      return;
    }
    const result = source === 'camera'
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.7, allowsEditing: true })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.7, allowsEditing: true });
    if (!result.canceled && result.assets[0]) setCapturedEvidenceUri(result.assets[0].uri);
  };

  if (query.isLoading) return <Loading fullScreen message="Cargando actividad..." />;
  if (!query.data) return <View style={styles.empty}><Text>Actividad no encontrada</Text></View>;
  const activity = query.data;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Card>
        <View style={styles.header}><Text style={styles.title}>{activity.tipo}</Text><StatusBadge status={activity.estado} /></View>
        <Text style={styles.secondary}>{activity.establecimiento?.nombre || 'Establecimiento'}</Text>
        {!!activity.descripcion && <Text style={styles.description}>{activity.descripcion}</Text>}
        <Text style={styles.secondary}>Fecha programada: {formatScheduledDate(activity.fechaProgramada)}</Text>
        {!!activity.inicio && <Text style={styles.secondary}>Inicio: {formatScheduledDate(activity.inicio)}</Text>}
        {!!activity.fin && <Text style={styles.secondary}>Finalización: {formatScheduledDate(activity.fin)}</Text>}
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
        <Text style={styles.help}>Capturá una foto y luego indicá la referencia interna emitida por el mecanismo de carga autorizado.</Text>
        <View style={styles.captureActions}>
          <Button title="Tomar foto" variant="outline" onPress={() => captureEvidence('camera')} icon={<Ionicons name="camera" size={18} color={colors.primary} />} style={styles.captureButton} />
          <Button title="Galería" variant="outline" onPress={() => captureEvidence('gallery')} icon={<Ionicons name="images" size={18} color={colors.primary} />} style={styles.captureButton} />
        </View>
        {!!capturedEvidenceUri && (
          <View style={styles.previewBox}>
            <Image source={{ uri: capturedEvidenceUri }} style={styles.preview} />
            <TouchableOpacity onPress={() => setCapturedEvidenceUri(null)} style={styles.removePreview}>
              <Ionicons name="close-circle" size={28} color={colors.error} />
            </TouchableOpacity>
            <Text style={styles.previewCaption}>Evidencia capturada en el dispositivo</Text>
          </View>
        )}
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
  captureActions: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  captureButton: { flex: 1 },
  previewBox: { marginBottom: spacing.md, position: 'relative' },
  preview: { width: '100%', height: 180, borderRadius: 8 },
  removePreview: { position: 'absolute', right: spacing.sm, top: spacing.sm, backgroundColor: colors.white, borderRadius: 14 },
  previewCaption: { color: colors.textSecondary, marginTop: spacing.xs },
  evidenceItem: { color: colors.text, paddingVertical: spacing.xs },
  back: { marginTop: spacing.sm },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
