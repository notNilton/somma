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
import { useAccounts, useTransactions, useCreateAccount, useCreateTransaction } from '../../src/hooks/useAccounts';
import { formatCentsToBRL, parseBRLToCents } from '../../src/utils/currency';
import { Card } from '../../src/components/Card';
import { Button } from '../../src/components/Button';
import { Input } from '../../src/components/Input';
import { Modal } from '../../src/components/Modal';

export default function AccountsScreen() {
  const { data: accounts = [], isLoading, refetch, isRefetching } = useAccounts();
  const { data: transactions = [], refetch: refetchTx } = useTransactions();
  const createAccountMutation = useCreateAccount();
  const createTxMutation = useCreateTransaction();

  // Modais
  const [accountModalVisible, setAccountModalVisible] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');
  const [newAccountBalance, setNewAccountBalance] = useState('');

  const [txModalVisible, setTxModalVisible] = useState(false);
  const [selectedAccountID, setSelectedAccountID] = useState('');
  const [txType, setTxType] = useState<'pix_in' | 'pix_out' | 'debit' | 'transfer'>('pix_out');
  const [txAmount, setTxAmount] = useState('');
  const [txDescription, setTxDescription] = useState('');

  const handleCreateAccount = async () => {
    if (!newAccountName.trim()) {
      Alert.alert('Atenção', 'Informe o nome da conta.');
      return;
    }
    const balanceCents = parseBRLToCents(newAccountBalance);
    try {
      await createAccountMutation.mutateAsync({
        name: newAccountName.trim(),
        balanceCents,
      });
      setAccountModalVisible(false);
      setNewAccountName('');
      setNewAccountBalance('');
    } catch (err: any) {
      Alert.alert('Erro', err.response?.data?.error || 'Não foi possível criar a conta.');
    }
  };

  const handleCreateTransaction = async () => {
    if (!selectedAccountID) {
      Alert.alert('Atenção', 'Selecione uma conta.');
      return;
    }
    const amountCents = parseBRLToCents(txAmount);
    if (amountCents <= 0) {
      Alert.alert('Atenção', 'Informe um valor válido.');
      return;
    }
    if (!txDescription.trim()) {
      Alert.alert('Atenção', 'Informe a descrição da transação.');
      return;
    }

    try {
      await createTxMutation.mutateAsync({
        accountId: selectedAccountID,
        amountCents,
        type: txType,
        description: txDescription.trim(),
      });
      setTxModalVisible(false);
      setTxAmount('');
      setTxDescription('');
    } catch (err: any) {
      Alert.alert('Erro', err.response?.data?.error || 'Não foi possível registrar a transação.');
    }
  };

  const handleRefresh = async () => {
    await Promise.all([refetch(), refetchTx()]);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={handleRefresh} tintColor="#10b981" />}
    >
      <View style={styles.actionRow}>
        <Button
          title="+ Nova Conta"
          onPress={() => setAccountModalVisible(true)}
          style={{ flex: 1, marginRight: 8 }}
        />
        <Button
          title="+ Nova Transação"
          variant="secondary"
          onPress={() => {
            if (accounts.length > 0 && !selectedAccountID) {
              setSelectedAccountID(accounts[0].id);
            }
            setTxModalVisible(true);
          }}
          style={{ flex: 1 }}
        />
      </View>

      <Text style={styles.sectionTitle}>Contas e Carteiras</Text>
      {accounts.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>Nenhuma conta cadastrada.</Text>
        </Card>
      ) : (
        accounts.map((acc) => (
          <Card key={acc.id} style={styles.accountCard}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.accountName}>{acc.name}</Text>
                <Text style={styles.accountType}>Conta Corrente / Carteira</Text>
              </View>
              <Text
                style={[
                  styles.accountBalance,
                  { color: acc.balanceCents >= 0 ? '#10b981' : '#ef4444' },
                ]}
              >
                {formatCentsToBRL(acc.balanceCents)}
              </Text>
            </View>
          </Card>
        ))
      )}

      <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Últimas Movimentações</Text>
      {transactions.length === 0 ? (
        <Card>
          <Text style={styles.emptyText}>Nenhuma transação registrada.</Text>
        </Card>
      ) : (
        transactions.map((tx) => {
          const isIncome = tx.type === 'pix_in';
          const typeNames: Record<string, string> = {
            pix_in: 'Pix Recebido',
            pix_out: 'Pix Enviado',
            debit: 'Débito',
            invoice_payment: 'Pagamento de Fatura',
            transfer: 'Transferência',
          };

          return (
            <Card key={tx.id} style={styles.txCard}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.txDesc}>{tx.description}</Text>
                  <Text style={styles.txMeta}>{typeNames[tx.type] || tx.type}</Text>
                </View>
                <Text
                  style={[
                    styles.txAmount,
                    { color: isIncome ? '#10b981' : '#1f2937' },
                  ]}
                >
                  {isIncome ? '+ ' : '- '}
                  {formatCentsToBRL(tx.amountCents)}
                </Text>
              </View>
            </Card>
          );
        })
      )}

      {/* Modal Criar Conta */}
      <Modal
        visible={accountModalVisible}
        onClose={() => setAccountModalVisible(false)}
        title="Nova Conta Corrente"
      >
        <Input
          label="Nome da Conta"
          placeholder="Ex: Nubank, Itaú, Carteira"
          value={newAccountName}
          onChangeText={setNewAccountName}
        />
        <Input
          label="Saldo Inicial (R$)"
          placeholder="0,00"
          keyboardType="numeric"
          value={newAccountBalance}
          onChangeText={setNewAccountBalance}
        />
        <Button
          title="Cadastrar Conta"
          loading={createAccountMutation.isPending}
          onPress={handleCreateAccount}
          style={{ marginTop: 12 }}
        />
      </Modal>

      {/* Modal Nova Transação */}
      <Modal
        visible={txModalVisible}
        onClose={() => setTxModalVisible(false)}
        title="Nova Transação Avulsa"
      >
        <Text style={styles.modalLabel}>Selecione a Conta:</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pillContainer}>
          {accounts.map((acc) => (
            <TouchableOpacity
              key={acc.id}
              style={[
                styles.pill,
                selectedAccountID === acc.id && styles.pillActive,
              ]}
              onPress={() => setSelectedAccountID(acc.id)}
            >
              <Text
                style={[
                  styles.pillText,
                  selectedAccountID === acc.id && styles.pillTextActive,
                ]}
              >
                {acc.name}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={styles.modalLabel}>Tipo de Transação:</Text>
        <View style={styles.typeRow}>
          {[
            { id: 'pix_out', label: 'Pix Saída' },
            { id: 'pix_in', label: 'Pix Entrada' },
            { id: 'debit', label: 'Débito' },
          ].map((t) => (
            <TouchableOpacity
              key={t.id}
              style={[styles.pill, txType === t.id && styles.pillActive, { flex: 1, marginHorizontal: 2 }]}
              onPress={() => setTxType(t.id as any)}
            >
              <Text
                style={[
                  styles.pillText,
                  txType === t.id && styles.pillTextActive,
                  { textAlign: 'center' },
                ]}
              >
                {t.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Input
          label="Valor (R$)"
          placeholder="0,00"
          keyboardType="numeric"
          value={txAmount}
          onChangeText={setTxAmount}
        />

        <Input
          label="Descrição"
          placeholder="Ex: Almoço, Transferência, etc."
          value={txDescription}
          onChangeText={setTxDescription}
        />

        <Button
          title="Salvar Transação"
          loading={createTxMutation.isPending}
          onPress={handleCreateTransaction}
          style={{ marginTop: 12 }}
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
    fontWeight: '700',
    color: '#111827',
  },
  accountType: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  accountBalance: {
    fontSize: 16,
    fontWeight: '700',
  },
  txCard: {
    paddingVertical: 12,
    marginVertical: 4,
  },
  txDesc: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2937',
  },
  txMeta: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  txAmount: {
    fontSize: 15,
    fontWeight: '700',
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
    marginTop: 8,
    marginBottom: 6,
  },
  pillContainer: {
    flexDirection: 'row',
    marginBottom: 10,
  },
  typeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  pill: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#f3f4f6',
    marginRight: 6,
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  pillActive: {
    backgroundColor: '#d1fae5',
    borderColor: '#10b981',
  },
  pillText: {
    fontSize: 13,
    color: '#4b5563',
    fontWeight: '500',
  },
  pillTextActive: {
    color: '#065f46',
    fontWeight: '700',
  },
});
