import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useDashboard } from '../../src/hooks/useDashboard';
import { formatCentsToBRL } from '../../src/utils/currency';
import { Card } from '../../src/components/Card';
import { removeToken } from '../../src/services/api';

export default function DashboardScreen() {
  const router = useRouter();
  const { data, isLoading, isError, refetch, isRefetching } = useDashboard();

  const handleLogout = async () => {
    await removeToken();
    router.replace('/(auth)/login');
  };

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#10b981" />
        <Text style={styles.loadingText}>Carregando resumo financeiro...</Text>
      </View>
    );
  }

  if (isError || !data) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>Não foi possível carregar os dados.</Text>
        <TouchableOpacity style={styles.retryButton} onPress={() => refetch()}>
          <Text style={styles.retryText}>Tentar Novamente</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const totalBalanceCents = data.accounts.reduce((acc, a) => acc + a.balanceCents, 0);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor="#10b981" />}
    >
      {/* Header com Saldo Consolidado */}
      <Card style={styles.heroCard}>
        <View style={styles.heroHeader}>
          <Text style={styles.heroLabel}>Saldo Total em Contas</Text>
          <TouchableOpacity onPress={handleLogout}>
            <Text style={styles.logoutText}>Sair</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.heroAmount}>{formatCentsToBRL(totalBalanceCents)}</Text>
        <Text style={styles.heroSubtext}>
          {data.accounts.length} {data.accounts.length === 1 ? 'conta ativa' : 'contas ativas'}
        </Text>
      </Card>

      {/* Seção de Contas */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Contas Bancárias e Carteiras</Text>
        <TouchableOpacity onPress={() => router.push('/(tabs)/accounts')}>
          <Text style={styles.sectionAction}>Ver todas</Text>
        </TouchableOpacity>
      </View>

      {data.accounts.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>Nenhuma conta cadastrada ainda.</Text>
        </Card>
      ) : (
        data.accounts.map((acc) => (
          <Card key={acc.id} style={styles.accountCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.accountName}>{acc.name}</Text>
              <Text style={[styles.accountBalance, { color: acc.balanceCents >= 0 ? '#10b981' : '#ef4444' }]}>
                {formatCentsToBRL(acc.balanceCents)}
              </Text>
            </View>
          </Card>
        ))
      )}

      {/* Seção de Cartões */}
      <View style={[styles.sectionHeader, { marginTop: 20 }]}>
        <Text style={styles.sectionTitle}>Cartões e Faturas</Text>
        <TouchableOpacity onPress={() => router.push('/(tabs)/cards')}>
          <Text style={styles.sectionAction}>Gerenciar</Text>
        </TouchableOpacity>
      </View>

      {data.cards.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>Nenhum cartão cadastrado.</Text>
        </Card>
      ) : (
        data.cards.map((card) => {
          const inv = card.currentInvoice;
          const statusColors: Record<string, string> = {
            open: '#3b82f6',
            closed: '#f59e0b',
            paid: '#10b981',
            overdue: '#ef4444',
          };
          const statusLabels: Record<string, string> = {
            open: 'Aberta',
            closed: 'Fechada',
            paid: 'Paga',
            overdue: 'Atrasada',
          };

          return (
            <Card key={card.id} style={styles.cardItem}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardName}>{card.name}</Text>
                <View
                  style={[
                    styles.badge,
                    { backgroundColor: (statusColors[inv.status] || '#6b7280') + '20' },
                  ]}
                >
                  <Text style={[styles.badgeText, { color: statusColors[inv.status] || '#6b7280' }]}>
                    Fatura {statusLabels[inv.status] || inv.status}
                  </Text>
                </View>
              </View>

              <View style={styles.limitsRow}>
                <View>
                  <Text style={styles.labelMuted}>Limite Disponível</Text>
                  <Text style={styles.availableLimit}>
                    {formatCentsToBRL(card.availableLimitCents)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.labelMuted}>Limite Total</Text>
                  <Text style={styles.totalLimit}>
                    {formatCentsToBRL(card.totalLimitCents)}
                  </Text>
                </View>
              </View>

              <View style={styles.divider} />

              <View style={styles.rowBetween}>
                <View>
                  <Text style={styles.labelMuted}>
                    Fatura Atual ({inv.month}/{inv.year})
                  </Text>
                  {inv.dueDate ? (
                    <Text style={styles.subDueDate}>Vence em {inv.dueDate}</Text>
                  ) : null}
                </View>
                <Text style={styles.invoiceAmount}>
                  {formatCentsToBRL(inv.totalAmountCents)}
                </Text>
              </View>
            </Card>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f9fafb',
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    marginTop: 12,
    color: '#6b7280',
    fontSize: 14,
  },
  errorText: {
    color: '#ef4444',
    fontSize: 15,
    marginBottom: 12,
  },
  retryButton: {
    backgroundColor: '#10b981',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  retryText: {
    color: '#ffffff',
    fontWeight: '600',
  },
  heroCard: {
    backgroundColor: '#064e3b',
    borderColor: '#047857',
    paddingVertical: 20,
  },
  heroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroLabel: {
    color: '#a7f3d0',
    fontSize: 14,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  logoutText: {
    color: '#fca5a5',
    fontSize: 13,
    fontWeight: '600',
  },
  heroAmount: {
    color: '#ffffff',
    fontSize: 32,
    fontWeight: '800',
    marginVertical: 8,
  },
  heroSubtext: {
    color: '#d1fae5',
    fontSize: 13,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 6,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1f2937',
  },
  sectionAction: {
    fontSize: 13,
    fontWeight: '600',
    color: '#10b981',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  accountCard: {
    paddingVertical: 14,
    marginVertical: 4,
  },
  accountName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#374151',
  },
  accountBalance: {
    fontSize: 16,
    fontWeight: '700',
  },
  cardItem: {
    marginVertical: 6,
  },
  cardName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  limitsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  labelMuted: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 2,
  },
  availableLimit: {
    fontSize: 15,
    fontWeight: '700',
    color: '#10b981',
  },
  totalLimit: {
    fontSize: 15,
    fontWeight: '600',
    color: '#4b5563',
  },
  divider: {
    height: 1,
    backgroundColor: '#f3f4f6',
    marginVertical: 12,
  },
  subDueDate: {
    fontSize: 11,
    color: '#9ca3af',
  },
  invoiceAmount: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1f2937',
  },
  emptyText: {
    color: '#9ca3af',
    textAlign: 'center',
    paddingVertical: 8,
  },
});
