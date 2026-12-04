// src/types/dashboard.ts
export interface CardSummary {
  id: string;
  name: string;
  totalLimitCents: number;
  availableLimitCents: number;
  currentInvoice: {
    id: string;
    month: number;
    year: number;
    closingDate: string;
    dueDate: string;
    totalAmountCents: number;
    status: 'open' | 'closed' | 'paid' | 'overdue';
  };
}

export interface AccountSummary {
  id: string;
  name: string;
  balanceCents: number;
}

export interface DashboardResponse {
  accounts: AccountSummary[];
  cards: CardSummary[];
}

export interface InvoiceInstallment {
  id: string;
  purchaseId: string;
  installmentNumber: number;
  amountCents: number;
  purchaseDescription: string;
  installmentsCount: number;
  purchaseDate: string;
}

export interface InvoiceDetail {
  id: string;
  creditCardId: string;
  month: number;
  year: number;
  closingDate: string;
  dueDate: string;
  status: 'open' | 'closed' | 'paid' | 'overdue';
  paidAt?: string;
  totalAmountCents: number;
  installments?: InvoiceInstallment[];
}

export interface TransactionItem {
  id: string;
  accountId: string;
  amountCents: number;
  type: 'pix_in' | 'pix_out' | 'debit' | 'invoice_payment' | 'transfer';
  description: string;
  invoiceId?: string;
  occurredAt: string;
}
