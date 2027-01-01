import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '@/services/api.svc';

export interface SiteConfig {
  hero_title: string;
  hero_subtitle: string;
  primary_color: string;
  trending_categories: string[];
  referral_reward_amount: number;
  referral_min_withdrawal: number;
  catalog_layout: Record<string, any> | null;
  gamification_config: Record<string, any> | null;
  onboarding_steps: any[] | null;
  app_quick_actions: any[] | null;
  ai_quick_actions: any[] | null;
  folio_access_mode: 'free' | 'premium';
  features_json: Record<string, any> | null;
  isLoading: boolean;
}

const defaultSiteConfig: SiteConfig = {
  hero_title: 'Learn by Building. Master Interviews.',
  hero_subtitle: 'Master coding, system design, and algorithmic problem solving.',
  primary_color: '#2563EB',
  trending_categories: ['Algorithms', 'System Design', 'Backend'],
  referral_reward_amount: 50,
  referral_min_withdrawal: 100,
  catalog_layout: null,
  gamification_config: null,
  onboarding_steps: null,
  app_quick_actions: null,
  ai_quick_actions: null,
  folio_access_mode: 'free',
  features_json: null,
  isLoading: true,
};

const SiteConfigContext = createContext<SiteConfig>(defaultSiteConfig);

export const SiteConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<SiteConfig>(defaultSiteConfig);

  useEffect(() => {
    let active = true;
    const fetchConfig = async () => {
      try {
        const data: any = await api.get('/settings/public');
        if (!active || !data || typeof data !== 'object') return;

        const rewardInr = Number(data.referral_reward_amount);
        const minWithdrawalInr = Number(data.referral_min_withdrawal);

        setConfig({
          ...defaultSiteConfig,
          hero_title: data.hero_title || defaultSiteConfig.hero_title,
          hero_subtitle: data.hero_subtitle || defaultSiteConfig.hero_subtitle,
          primary_color: data.primary_color || defaultSiteConfig.primary_color,
          trending_categories: Array.isArray(data.trending_categories)
            ? data.trending_categories
            : defaultSiteConfig.trending_categories,
          referral_reward_amount: Number.isFinite(rewardInr) && rewardInr >= 0
            ? rewardInr
            : defaultSiteConfig.referral_reward_amount,
          referral_min_withdrawal: Number.isFinite(minWithdrawalInr) && minWithdrawalInr >= 100
            ? minWithdrawalInr
            : defaultSiteConfig.referral_min_withdrawal,
          catalog_layout: data.catalog_layout || null,
          gamification_config: data.gamification_config || null,
          onboarding_steps: Array.isArray(data.onboarding_steps) ? data.onboarding_steps : null,
          app_quick_actions: Array.isArray(data.app_quick_actions) ? data.app_quick_actions : null,
          ai_quick_actions: Array.isArray(data.ai_quick_actions) ? data.ai_quick_actions : null,
          folio_access_mode: data.folio_access_mode === 'premium' ? 'premium' : 'free',
          features_json: data.features_json || null,
          isLoading: false,
        });
      } catch {
        if (active) {
          setConfig((prev) => ({ ...prev, isLoading: false }));
        }
      }
    };

    void fetchConfig();
    return () => {
      active = false;
    };
  }, []);

  return <SiteConfigContext.Provider value={config}>{children}</SiteConfigContext.Provider>;
};

export const useSiteConfig = () => useContext(SiteConfigContext);
