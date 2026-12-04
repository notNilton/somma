import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../services/api';
import { CardSummary, InvoiceDetail } from '../types/dashboard';

export interface CreateCardInput {
  name: string;
  totalLimitCents: number;
  closingDay: number;
  dueDay: number;
}

export interface CreatePurchaseInput {
  cardId: string;
  description: string;
  totalAmountCents: number;
  installmentsCount: number;
  purchaseDate?: string;
}

export interface PayInvoiceInput {
  invoiceId: string;
  accountId: string;
}

export const useCards = () => {
  return useQuery<CardSummary[]>({
    queryKey: ['cards'],
    queryFn: async () => {
      const { data } = await api.get<CardSummary[]>('/cards');
      return data;
    },
  });
};

export const useCardInvoices = (cardId: string | null) => {
  return useQuery<InvoiceDetail[]>({
    queryKey: ['cards', cardId, 'invoices'],
    queryFn: async () => {
      if (!cardId) return [];
      const { data } = await api.get<InvoiceDetail[]>(`/cards/${cardId}/invoices`);
      return data;
    },
    enabled: !!cardId,
  });
};

export const useCreateCard = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: CreateCardInput) => {
      const { data } = await api.post<CardSummary>('/cards', input);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cards'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
};

export const useCreatePurchase = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ cardId, ...purchaseData }: CreatePurchaseInput) => {
      const { data } = await api.post(`/cards/${cardId}/purchases`, purchaseData);
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['cards'] });
      queryClient.invalidateQueries({ queryKey: ['cards', variables.cardId, 'invoices'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
};

export const usePayInvoice = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ invoiceId, accountId }: PayInvoiceInput) => {
      const { data } = await api.post(`/invoices/${invoiceId}/pay`, { accountId });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cards'] });
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
    },
  });
};
