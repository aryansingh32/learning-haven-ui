import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api.svc';

export const useCatalogSettings = () => {
    return useQuery({
        queryKey: ['catalog_settings'],
        queryFn: async () => {
            const data = await api.get<Record<string, any>>('/settings/public');
            return data?.catalog_layout || null;
        },
        staleTime: 5 * 60 * 1000,
    });
};
