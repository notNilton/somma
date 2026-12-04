// src/utils/currency.ts
export const formatCentsToBRL = (cents: number): string => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(cents / 100);
};

export const parseBRLToCents = (amountStr: string): number => {
  const cleanStr = amountStr.replace(/\D/g, '');
  return parseInt(cleanStr, 10) || 0;
};
