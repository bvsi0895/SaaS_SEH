import apiClient from './client';
import type { Establecimiento } from '../types';

export const establecimientosApi = {
  getMine: async (): Promise<Establecimiento[]> => {
    const response = await apiClient.get<Establecimiento[]>('/auth/establecimientos');
    return response.data;
  },
};
