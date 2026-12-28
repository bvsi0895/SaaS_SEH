import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { actividadesApi } from '../../src/api/actividades';
import { establecimientosApi } from '../../src/api/establecimientos';
import Button from '../../src/components/Button';
import Card from '../../src/components/Card';
import Input from '../../src/components/Input';
import Loading from '../../src/components/Loading';
import { colors, fontSize, spacing, borderRadius } from '../../src/constants/theme';
import type { TipoActividadTecnica } from '../../src/types';
import { createIdempotencyKeyFactory, formatScheduledDate, serializeScheduledDate } from '../../src/domain/mobileBehaviors';

const types: { value: TipoActividadTecnica; label: string }[] = [
  { value: 'INSPECCION', label: 'Inspección' },
  { value: 'RELEVAMIENTO', label: 'Relevamiento' },
  { value: 'SEGUIMIENTO', label: 'Seguimiento' },
  { value: 'CAPACITACION', label: 'Capacitación' },
  { value: 'REUNION', label: 'Reunión' },
  { value: 'OTRA', label: 'Otra' },
];

export default function NuevaActividadScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [type, setType] = useState<TipoActividadTecnica>('RELEVAMIENTO');
  const [establishmentId, setEstablishmentId] = useState<string>();
  const [description, setDescription] = useState('');
  const [sector, setSector] = useState('');
  const [scheduledAt, setScheduledAt] = useState<Date | null>(null);
  const [pickerMode, setPickerMode] = useState<'date' | 'time' | null>(null);
  const [idempotencyKeyFactory] = useState(() => createIdempotencyKeyFactory());
  const { data: establishments, isLoading } = useQuery({
    queryKey: ['establecimientos'],
    queryFn: establecimientosApi.getMine,
  });

  const mutation = useMutation({
    mutationFn: actividadesApi.create,
    onSuccess: (activity) => {
      queryClient.invalidateQueries({ queryKey: ['actividades-tecnicas'] });
      router.replace(`/actividad/${activity.id}`);
    },
    onError: (error: any) => Alert.alert('Error', error.response?.data?.message || 'No se pudo crear la actividad'),
  });

  if (isLoading) return <Loading fullScreen message="Cargando establecimientos..." />;

  const submit = () => {
    if (!establishmentId) {
      Alert.alert('Error', 'Selecciona el establecimiento');
      return;
    }
    mutation.mutate({
      tipo: type,
      establecimientoId: establishmentId,
      responsableSectorNombre: sector.trim() || undefined,
      descripcion: description.trim() || undefined,
      fechaProgramada: scheduledAt ? serializeScheduledDate(scheduledAt) : undefined,
      idempotencyKey: idempotencyKeyFactory(),
      fuenteRegistro: 'MOVIL',
    });
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.label}>Tipo de actividad</Text>
      <View style={styles.typeGrid}>
        {types.map((item) => (
          <TouchableOpacity
            key={item.value}
            style={[styles.typeOption, type === item.value && styles.typeSelected]}
            onPress={() => setType(item.value)}
          >
            <Text style={[styles.typeText, type === item.value && styles.typeTextSelected]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Establecimiento</Text>
      {establishments?.map((establishment) => (
        <TouchableOpacity
          key={establishment.id}
          style={[styles.establishment, establishment.id === establishmentId && styles.establishmentSelected]}
          onPress={() => setEstablishmentId(establishment.id)}
        >
          <Text style={styles.establishmentName}>{establishment.nombre}</Text>
          {!!establishment.direccion && <Text style={styles.establishmentAddress}>{establishment.direccion}</Text>}
        </TouchableOpacity>
      ))}

      <Input label="Sector responsable (opcional)" value={sector} onChangeText={setSector} placeholder="Ej. Producción" />
      <Text style={styles.label}>Fecha y hora programada (opcional)</Text>
      <View style={styles.dateActions}>
        <Button
          title={scheduledAt ? formatScheduledDate(scheduledAt) : 'Elegir fecha'}
          variant="outline"
          size="small"
          onPress={() => setPickerMode('date')}
          style={styles.dateButton}
        />
        <Button
          title={scheduledAt ? 'Cambiar hora' : 'Elegir hora'}
          variant="outline"
          size="small"
          onPress={() => setPickerMode('time')}
          style={styles.dateButton}
        />
      </View>
      {!!scheduledAt && <Text style={styles.scheduledPreview}>Programada: {formatScheduledDate(scheduledAt)}</Text>}
      {!!scheduledAt && <Button title="Quitar fecha programada" variant="outline" size="small" onPress={() => setScheduledAt(null)} />}
      {!!pickerMode && (
        <DateTimePicker
          value={scheduledAt || new Date()}
          mode={pickerMode}
          is24Hour
          display="default"
          onChange={(_event, selected) => {
            setPickerMode(null);
            if (!selected) return;
            if (pickerMode === 'date' && scheduledAt) {
              const next = new Date(scheduledAt);
              next.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
              setScheduledAt(next);
            } else if (pickerMode === 'time' && scheduledAt) {
              const next = new Date(scheduledAt);
              next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
              setScheduledAt(next);
            } else {
              setScheduledAt(selected);
            }
          }}
        />
      )}
      <Input
        label="Descripción (opcional)"
        value={description}
        onChangeText={setDescription}
        placeholder="Objetivo de la visita..."
        multiline
        numberOfLines={4}
        style={styles.textArea}
      />
      {!establishments?.length && (
        <Card style={styles.warning}><Text style={styles.warningText}>No hay establecimientos activos autorizados en el contexto actual.</Text></Card>
      )}
      <Button title="Programar actividad" onPress={submit} loading={mutation.isPending} disabled={!establishmentId} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, paddingBottom: spacing.xl },
  label: { color: colors.text, fontWeight: '600', marginTop: spacing.md, marginBottom: spacing.sm },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  typeOption: { width: '48%', padding: spacing.md, borderRadius: borderRadius.md, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.lightGray },
  typeSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  typeText: { color: colors.text, textAlign: 'center' },
  typeTextSelected: { color: colors.white, fontWeight: '600' },
  establishment: { backgroundColor: colors.white, padding: spacing.md, borderRadius: borderRadius.md, borderWidth: 2, borderColor: 'transparent', marginBottom: spacing.sm },
  establishmentSelected: { borderColor: colors.primary },
  establishmentName: { color: colors.text, fontWeight: '600' },
  establishmentAddress: { color: colors.textSecondary, marginTop: spacing.xs },
  textArea: { minHeight: 100, textAlignVertical: 'top' },
  dateActions: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
  dateButton: { flex: 1 },
  scheduledPreview: { color: colors.textSecondary, marginBottom: spacing.sm },
  warning: { marginVertical: spacing.lg, backgroundColor: '#fff4e5' },
  warningText: { color: colors.warning },
});
