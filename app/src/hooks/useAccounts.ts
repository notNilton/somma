import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import { AccountSummary, TransactionItem } from '../types/dashboard';

export interface CreateAccountInput {
  name: string;
  balanceCents: number;
}

export interface CreateTransactionInput {
  accountId: string;
  amountCents: number;
  type: 'pix_in' | 'pix_out' | 'debit' | 'transfer';
  description: string;
}

export const useAccounts = () => {
  return useQuery<AccountSummary[]>({
    queryKey: ['accounts'],
    queryFn: async () => {
      const { data } = await api.get<AccountSummary[]>('/accounts');
      return data;
    },
  });
};

export const useTransactions = () => {
  return useQuery<TransactionItem[]>({
    queryKey: ['transactions'],
    queryFn: async () => {
      const { data } = await api.get<TransactionItem[]>('/transactions');
      return data;
    },
  });
};

export const useCreateAccount = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateAccountInput) => {
      const { data } = await api.post<AccountSummary>('/accounts', input);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
};

export const useCreateTransaction = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateTransactionInput) => {
      const { data } = await api.post<TransactionItem>('/transactions', input);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
};
