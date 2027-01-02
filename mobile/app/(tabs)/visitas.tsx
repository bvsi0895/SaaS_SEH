import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { actividadesApi } from '../../src/api/actividades';
import { useAuth } from '../../src/contexts/AuthContext';
import Card from '../../src/components/Card';
import Button from '../../src/components/Button';
import StatusBadge from '../../src/components/StatusBadge';
import Loading from '../../src/components/Loading';
import { colors, fontSize, spacing } from '../../src/constants/theme';
import { formatOperationalDateTime } from '../../src/utils/operationalDates';

const tipoLabels: Record<string, string> = {
  INSPECCION: 'Inspección',
  CAPACITACION: 'Capacitación',
  INVESTIGACION_ACCIDENTE: 'Investigación de accidente',
  SEGUIMIENTO: 'Seguimiento',
  SIMULACRO: 'Simulacro',
  RELEVAMIENTO: 'Relevamiento',
  REUNION: 'Reunión',
  OTRA: 'Otra',
};

export default function VisitasScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ['actividades-tecnicas'],
    queryFn: () => actividadesApi.list(),
  });

  if (isLoading) return <Loading fullScreen message="Cargando visitas..." />;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
    >
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Visitas y actividades</Text>
          <Text style={styles.subtitle}>Seguimiento operativo del contexto activo</Text>
        </View>
        {user?.rol !== 'ADMIN_SAAS' && (
          <Button
            title="Nueva"
            size="small"
            onPress={() => router.push('/actividad/nueva')}
            icon={<Ionicons name="add" size={18} color={colors.white} />}
          />
        )}
      </View>

      {data && data.length > 0 ? data.map((activity) => (
        <Card key={activity.id} style={styles.card} onPress={() => router.push(`/actividad/${activity.id}`)}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>{tipoLabels[activity.tipo] || activity.tipo}</Text>
            <StatusBadge status={activity.estado} size="small" />
          </View>
          <Text style={styles.establishment}>{activity.establecimiento?.nombre || 'Establecimiento'}</Text>
          {!!activity.descripcion && <Text style={styles.description} numberOfLines={2}>{activity.descripcion}</Text>}
          {!!activity.fechaProgramada && (
            <Text style={styles.date}>{formatOperationalDateTime(activity.fechaProgramada)}</Text>
          )}
        </Card>
      )) : (
        <Card style={styles.empty}>
          <Ionicons name="calendar-outline" size={42} color={colors.gray} />
          <Text style={styles.emptyTitle}>No hay actividades técnicas</Text>
          <Text style={styles.emptyText}>Las visitas asignadas aparecerán aquí.</Text>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, paddingBottom: spacing.xl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.lg },
  title: { fontSize: fontSize.xl, fontWeight: '700', color: colors.text },
  subtitle: { color: colors.textSecondary, marginTop: spacing.xs },
  card: { marginBottom: spacing.sm },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  cardTitle: { flex: 1, fontSize: fontSize.md, fontWeight: '600', color: colors.text },
  establishment: { color: colors.textSecondary, marginTop: spacing.sm },
  description: { color: colors.text, marginTop: spacing.sm },
  date: { color: colors.gray, fontSize: fontSize.xs, marginTop: spacing.sm },
  empty: { alignItems: 'center', padding: spacing.xl, marginTop: spacing.lg },
  emptyTitle: { color: colors.text, fontSize: fontSize.md, fontWeight: '600', marginTop: spacing.md },
  emptyText: { color: colors.textSecondary, marginTop: spacing.xs },
});
