import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/services/api.svc';

export interface CmsPageRecord {
  page_key: string;
  route_path: string;
  title: string;
  category: string;
  description: string | null;
  is_enabled: boolean;
  content_json: Record<string, any>;
  updated_at?: string;
}

function isPlainObject(v: unknown): v is Record<string, any> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Deep-merges DB-backed CMS JSON over typed structural defaults so partial
 * Admin overrides cleanly update nested labels without dropping omitted fields.
 */
export function deepMergeCms<T extends Record<string, any>>(
  defaults: T,
  remote?: Record<string, any> | null
): T {
  if (!remote || !isPlainObject(remote)) return defaults;

  const result: Record<string, any> = { ...defaults };
  for (const [key, value] of Object.entries(remote)) {
    if (value === undefined || value === null) continue;
    const baseVal = result[key];
    if (Array.isArray(value)) {
      result[key] = value;
    } else if (isPlainObject(value) && isPlainObject(baseVal)) {
      result[key] = deepMergeCms(baseVal, value);
    } else {
      result[key] = value;
    }
  }
  return result as T;
}

/** Fetches the batched public CMS map once and shares it via React Query cache. */
export function useAllCmsPages() {
  return useQuery<Record<string, CmsPageRecord>>({
    queryKey: ['cms-pages'],
    queryFn: async () => {
      try {
        const res: any = await api.get('/cms/pages');
        return (res?.pages && typeof res.pages === 'object') ? res.pages : {};
      } catch {
        return {};
      }
    },
    staleTime: 60_000,
    retry: 1,
  });
}

/**
 * Hydrates a single page or shell slice from `/api/cms/pages` with safe
 * structural defaults when DB content has not yet customized a specific key.
 */
export function usePageCms<T extends Record<string, any>>(pageKey: string, defaults: T) {
  const { data: pages, isLoading, isError } = useAllCmsPages();
  const page = pages?.[pageKey] ?? null;

  const content = useMemo(
    () => deepMergeCms(defaults, page?.content_json),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page?.updated_at, page?.content_json]
  );

  return {
    content,
    page,
    isEnabled: page ? page.is_enabled !== false : true,
    isLoading,
    isError,
  };
}
