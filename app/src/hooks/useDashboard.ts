import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api';
import { DashboardResponse } from '../types/dashboard';

export const useDashboard = () => {
  return useQuery<DashboardResponse>({
    queryKey: ['dashboard'],
    queryFn: async () => {
      const { data } = await api.get<DashboardResponse>('/dashboard');
      return data;
    },
  });
};
