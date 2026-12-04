import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native';
import { useCards, useCardInvoices, useCreateCard, useCreatePurchase, usePayInvoice } from '../../src/hooks/useCards';
import { useAccounts } from '../../src/hooks/useAccounts';
import { formatCentsToBRL, parseBRLToCents } from '../../src/utils/currency';
import { Card } from '../../src/components/Card';
import { Button } from '../../src/components/Button';
import { Input } from '../../src/components/Input';
import { Modal } from '../../src/components/Modal';

export default function CardsScreen() {
  const { data: cards = [], isLoading, refetch, isRefetching } = useCards();
  const { data: accounts = [] } = useAccounts();
  const createCardMutation = useCreateCard();
  const createPurchaseMutation = useCreatePurchase();
  const payInvoiceMutation = usePayInvoice();

  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const activeCardId = selectedCardId || (cards.length > 0 ? cards[0].id : null);
  const { data: invoices = [], refetch: refetchInvoices } = useCardInvoices(activeCardId);

  // Modais
  const [cardModalVisible, setCardModalVisible] = useState(false);
  const [newCardName, setNewCardName] = useState('');
  const [newCardLimit, setNewCardLimit] = useState('');
  const [newClosingDay, setNewClosingDay] = useState('');
  const [newDueDay, setNewDueDay] = useState('');

  const [purchaseModalVisible, setPurchaseModalVisible] = useState(false);
  const [purchaseCardId, setPurchaseCardId] = useState('');
  const [purchaseDesc, setPurchaseDesc] = useState('');
  const [purchaseAmount, setPurchaseAmount] = useState('');
  const [purchaseInstallments, setPurchaseInstallments] = useState('1');

  const [payModalVisible, setPayModalVisible] = useState(false);
  const [invoiceToPay, setInvoiceToPay] = useState<any>(null);
  const [payAccountID, setPayAccountID] = useState('');

  const handleCreateCard = async () => {
    if (!newCardName.trim()) {
      Alert.alert('Atenção', 'Informe o nome do cartão.');
      return;
    }
    const limitCents = parseBRLToCents(newCardLimit);
    const closing = parseInt(newClosingDay, 10);
    const due = parseInt(newDueDay, 10);

    if (closing < 1 || closing > 31 || due < 1 || due > 31) {
      Alert.alert('Atenção', 'Dia de corte e vencimento devem ser entre 1 e 31.');
      return;
    }

    try {
      await createCardMutation.mutateAsync({
        name: newCardName.trim(),
        totalLimitCents: limitCents,
        closingDay: closing,
        dueDay: due,
      });
      setCardModalVisible(false);
      setNewCardName('');
      setNewCardLimit('');
      setNewClosingDay('');
      setNewDueDay('');
    } catch (err: any) {
      Alert.alert('Erro', err.response?.data?.error || 'Não foi possível cadastrar o cartão.');
    }
  };

  const handleCreatePurchase = async () => {
    const cardId = purchaseCardId || activeCardId;
    if (!cardId) {
      Alert.alert('Atenção', 'Selecione um cartão.');
      return;
    }
    const totalCents = parseBRLToCents(purchaseAmount);
    if (totalCents <= 0) {
      Alert.alert('Atenção', 'Informe o valor total da compra.');
      return;
    }
    const installments = parseInt(purchaseInstallments, 10) || 1;

    try {
      await createPurchaseMutation.mutateAsync({
        cardId,
        description: purchaseDesc.trim() || 'Compra no cartão',
        totalAmountCents: totalCents,
        installmentsCount: installments,
      });
      setPurchaseModalVisible(false);
      setPurchaseDesc('');
      setPurchaseAmount('');
      setPurchaseInstallments('1');
    } catch (err: any) {
      Alert.alert('Erro', err.response?.data?.error || 'Erro ao registrar compra.');
    }
  };

  const handlePayInvoice = async () => {
    if (!invoiceToPay || !payAccountID) {
      Alert.alert('Atenção', 'Selecione a conta pagadora.');
      return;
    }

    try {
      await payInvoiceMutation.mutateAsync({
        invoiceId: invoiceToPay.id,
        accountId: payAccountID,
      });
      setPayModalVisible(false);
      setInvoiceToPay(null);
      Alert.alert('Sucesso', 'Fatura liquidada com sucesso! Limite recomposto.');
    } catch (err: any) {
      Alert.alert('Erro', err.response?.data?.error || 'Não foi possível liquidar a fatura.');
    }
  };

  const handleRefresh = async () => {
    await Promise.all([refetch(), refetchInvoices()]);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={handleRefresh} tintColor="#10b981" />}
    >
      <View style={styles.actionRow}>
        <Button
          title="+ Novo Cartão"
          onPress={() => setCardModalVisible(true)}
          style={{ flex: 1, marginRight: 8 }}
        />
        <Button
          title="+ Nova Compra"
          variant="secondary"
          onPress={() => {
            if (activeCardId) setPurchaseCardId(activeCardId);
            setPurchaseModalVisible(true);
          }}
          style={{ flex: 1 }}
        />
      </View>

      <Text style={styles.sectionTitle}>Selecione o Cartão</Text>
      {cards.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>Nenhum cartão cadastrado.</Text>
        </Card>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
          {cards.map((c) => {
            const isSelected = c.id === activeCardId;
            return (
              <TouchableOpacity
                key={c.id}
                onPress={() => setSelectedCardId(c.id)}
                activeOpacity={0.8}
              >
                <Card style={[styles.cardItem, isSelected && styles.cardSelected]}>
                  <Text style={[styles.cardTitle, isSelected && styles.cardTitleSelected]}>{c.name}</Text>
                  <Text style={styles.cardSub}>Limite Disponível:</Text>
                  <Text style={[styles.cardLimit, isSelected && styles.cardLimitSelected]}>
                    {formatCentsToBRL(c.availableLimitCents)}
                  </Text>
                  <Text style={styles.cardTotal}>Total: {formatCentsToBRL(c.totalLimitCents)}</Text>
                </Card>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* Detalhamento de Faturas do Cartão Selecionado */}
      <Text style={styles.sectionTitle}>Faturas do Cartão</Text>
      {invoices.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>Nenhuma fatura encontrada para este cartão.</Text>
        </Card>
      ) : (
        invoices.map((inv) => {
          const isPaid = inv.status === 'paid';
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
            <Card key={inv.id} style={styles.invoiceCard}>
              <View style={styles.rowBetween}>
                <View>
                  <Text style={styles.invoiceMonth}>
                    Fatura {inv.month.toString().padStart(2, '0')}/{inv.year}
                  </Text>
                  <Text style={styles.invoiceDates}>
                    Corte: {inv.closingDate} • Venc: {inv.dueDate}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <View style={[styles.badge, { backgroundColor: (statusColors[inv.status] || '#6b7280') + '20' }]}>
                    <Text style={[styles.badgeText, { color: statusColors[inv.status] || '#6b7280' }]}>
                      {statusLabels[inv.status] || inv.status}
                    </Text>
                  </View>
                  <Text style={styles.invoiceTotal}>{formatCentsToBRL(inv.totalAmountCents)}</Text>
                </View>
              </View>

              {/* Parcelas dentro da fatura */}
              {inv.installments && inv.installments.length > 0 ? (
                <View style={styles.installmentsList}>
                  <Text style={styles.installmentsHeader}>Lançamentos / Parcelas:</Text>
                  {inv.installments.map((inst) => (
                    <View key={inst.id} style={styles.installmentItem}>
                      <Text style={styles.instDesc}>
                        {inst.purchaseDescription} ({inst.installmentNumber}/{inst.installmentsCount})
                      </Text>
                      <Text style={styles.instAmount}>{formatCentsToBRL(inst.amountCents)}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {!isPaid && inv.totalAmountCents > 0 ? (
                <Button
                  title="Pagar Fatura"
                  variant="primary"
                  onPress={() => {
                    setInvoiceToPay(inv);
                    if (accounts.length > 0) setPayAccountID(accounts[0].id);
                    setPayModalVisible(true);
                  }}
                  style={{ marginTop: 12 }}
                />
              ) : null}
            </Card>
          );
        })
      )}

      {/* Modal Criar Cartão */}
      <Modal
        visible={cardModalVisible}
        onClose={() => setCardModalVisible(false)}
        title="Novo Cartão de Crédito"
      >
        <Input
          label="Nome do Cartão"
          placeholder="Ex: Nubank Ultravioleta"
          value={newCardName}
          onChangeText={setNewCardName}
        />
        <Input
          label="Limite Total (R$)"
          placeholder="5.000,00"
          keyboardType="numeric"
          value={newCardLimit}
          onChangeText={setNewCardLimit}
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Input
              label="Dia de Fechamento"
              placeholder="Ex: 10"
              keyboardType="numeric"
              value={newClosingDay}
              onChangeText={setNewClosingDay}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Dia de Vencimento"
              placeholder="Ex: 17"
              keyboardType="numeric"
              value={newDueDay}
              onChangeText={setNewDueDay}
            />
          </View>
        </View>
        <Button
          title="Cadastrar Cartão"
          loading={createCardMutation.isPending}
          onPress={handleCreateCard}
          style={{ marginTop: 12 }}
        />
      </Modal>

      {/* Modal Nova Compra */}
      <Modal
        visible={purchaseModalVisible}
        onClose={() => setPurchaseModalVisible(false)}
        title="Lançar Compra no Cartão"
      >
        <Input
          label="Descrição da Compra"
          placeholder="Ex: Notebook, Supermercado"
          value={purchaseDesc}
          onChangeText={setPurchaseDesc}
        />
        <Input
          label="Valor Total (R$)"
          placeholder="0,00"
          keyboardType="numeric"
          value={purchaseAmount}
          onChangeText={setPurchaseAmount}
        />
        <Input
          label="Número de Parcelas (1 a 24)"
          placeholder="1"
          keyboardType="numeric"
          value={purchaseInstallments}
          onChangeText={setPurchaseInstallments}
        />
        <Button
          title="Registrar Compra"
          loading={createPurchaseMutation.isPending}
          onPress={handleCreatePurchase}
          style={{ marginTop: 12 }}
        />
      </Modal>

      {/* Modal Pagar Fatura */}
      <Modal
        visible={payModalVisible}
        onClose={() => setPayModalVisible(false)}
        title={`Pagar Fatura (${invoiceToPay ? formatCentsToBRL(invoiceToPay.totalAmountCents) : ''})`}
      >
        <Text style={styles.modalLabel}>Selecione a Conta de Débito:</Text>
        <ScrollView style={{ maxHeight: 180, marginBottom: 12 }}>
          {accounts.map((acc) => (
            <TouchableOpacity
              key={acc.id}
              style={[
                styles.accountOption,
                payAccountID === acc.id && styles.accountOptionActive,
              ]}
              onPress={() => setPayAccountID(acc.id)}
            >
              <Text style={styles.optionName}>{acc.name}</Text>
              <Text style={styles.optionBalance}>Saldo: {formatCentsToBRL(acc.balanceCents)}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
        <Button
          title="Confirmar Liquidação"
          loading={payInvoiceMutation.isPending}
          onPress={handlePayInvoice}
        />
      </Modal>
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
  actionRow: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 8,
  },
  cardItem: {
    width: 220,
    marginRight: 12,
    borderWidth: 2,
    borderColor: '#e5e7eb',
  },
  cardSelected: {
    borderColor: '#10b981',
    backgroundColor: '#ecfdf5',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#374151',
  },
  cardTitleSelected: {
    color: '#065f46',
  },
  cardSub: {
    fontSize: 11,
    color: '#6b7280',
    marginTop: 8,
  },
  cardLimit: {
    fontSize: 18,
    fontWeight: '800',
    color: '#10b981',
  },
  cardLimitSelected: {
    color: '#047857',
  },
  cardTotal: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 4,
  },
  invoiceCard: {
    marginVertical: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  invoiceMonth: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
  },
  invoiceDates: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  invoiceTotal: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1f2937',
  },
  installmentsList: {
    marginTop: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
  },
  installmentsHeader: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4b5563',
    marginBottom: 6,
  },
  installmentItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  instDesc: {
    fontSize: 13,
    color: '#6b7280',
  },
  instAmount: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
  emptyText: {
    color: '#9ca3af',
    textAlign: 'center',
    paddingVertical: 8,
  },
  modalLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 8,
  },
  accountOption: {
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    marginBottom: 6,
    backgroundColor: '#f9fafb',
  },
  accountOptionActive: {
    borderColor: '#10b981',
    backgroundColor: '#ecfdf5',
  },
  optionName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#111827',
  },
  optionBalance: {
    fontSize: 13,
    color: '#059669',
    marginTop: 2,
  },
});
