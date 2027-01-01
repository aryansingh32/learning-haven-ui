import { render, screen, fireEvent } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockApiGet = vi.fn();

vi.mock('@/services/api.svc', () => ({
  api: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
  default: {
    get: (...args: unknown[]) => mockApiGet(...args),
  },
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', full_name: 'Aarav Mehta', email: 'aarav@example.com' },
    isAuthenticated: true,
    logout: vi.fn(),
  }),
}));

vi.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({ theme: 'light', setTheme: vi.fn(), toggleTheme: vi.fn() }),
}));

vi.mock('@/hooks/use-mobile', () => ({
  useIsMobile: () => false,
  SHELL_BREAKPOINT: 1024,
}));

vi.mock('@/context/RoadmapContext', () => ({
  RoadmapProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useRoadmap: () => ({ setAssistantOpen: vi.fn(), knowledgeGraph: [], weakAreas: [], strongAreas: [] }),
}));

vi.mock('@/services/entitlement.service', () => ({
  EntitlementProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/hooks/useCampus', () => ({
  useCampusMe: () => ({ isStudent: false }),
}));

vi.mock('@/features/campus/NotificationBell', () => ({
  NotificationBell: () => <div data-testid="notif-bell" />,
}));

vi.mock('@/features/account/EmailVerifyBanner', () => ({
  EmailVerifyBanner: () => null,
}));

vi.mock('@/features/system/SystemStatus', () => ({
  AnnouncementBar: () => null,
}));

vi.mock('@/components/CommandSpotlight', () => ({
  CommandSpotlight: () => null,
}));

vi.mock('@/components/NavScrollGuide', () => ({
  NavScrollGuide: ({ children, ariaLabel }: { children: React.ReactNode; ariaLabel?: string }) => (
    <nav aria-label={ariaLabel}>{children}</nav>
  ),
}));

vi.mock('@/components/GlobalAIAssistant', () => ({
  GlobalAIAssistant: () => null,
}));

import { deepMergeCms } from '@/hooks/usePageCms';
import { AppLayout } from '@/components/AppLayout';
import { HeroCarousel } from '@/components/catalog/HeroCarousel';
import { PartnerMarquee } from '@/components/catalog/PartnerMarquee';
import ReferralsPage from '@/pages/ReferralsPage';
import { SiteConfigProvider } from '@/context/SiteConfigContext';

beforeAll(() => {
  if (typeof window.matchMedia !== 'function') {
    window.matchMedia = (() => ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
});

function renderWrapped(ui: React.ReactElement, path = '/dashboard') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <SiteConfigProvider>
        <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
      </SiteConfigProvider>
    </QueryClientProvider>
  );
}

describe('Per-Page CMS, AppLayout & Dynamic Referrals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiGet.mockImplementation(async (url: string) => {
      if (url === '/cms/pages') {
        return {
          pages: {
            site_shell: {
              page_key: 'site_shell',
              route_path: '*',
              title: 'Global Shell',
              category: 'Global Shell & Auth',
              description: null,
              is_enabled: true,
              content_json: {
                brandName: 'CustomAcademy',
                tagline: 'Build & Defend',
              },
            },
          },
        };
      }
      if (url === '/settings/public') {
        return {
          referral_reward_amount: 75,
          referral_min_withdrawal: 200,
        };
      }
      if (url === '/referrals/info') {
        return {
          referral_code: 'FORGE75',
          stats: { total_referrals: 2, total_earned: 15000, wallet_balance: 7500 },
          config: { reward_amount_inr: 75, min_withdrawal_inr: 200 },
          tiers: [{ name: 'Bronze', min: 0, max: 4 }],
          current_tier: { name: 'Bronze', min: 0, max: 4 },
          referrals: [],
        };
      }
      if (url === '/referrals/leaderboard') return [];
      return {};
    });
  });

  it('deepMergeCms recursively overrides nested CMS objects without dropping sibling defaults', () => {
    const defaults = {
      brandName: 'Forge',
      greetingSubtitles: { newLearner: 'Start today', returningLearner: 'Welcome back' },
      bullets: ['A', 'B'],
    };
    const merged = deepMergeCms(defaults, {
      greetingSubtitles: { newLearner: 'Custom hello' },
      bullets: ['X'],
    });
    expect(merged.brandName).toBe('Forge');
    expect(merged.greetingSubtitles).toEqual({
      newLearner: 'Custom hello',
      returningLearner: 'Welcome back',
    });
    expect(merged.bullets).toEqual(['X']);
  });

  it('AppLayout hides top header inside /chapter/ routes and keeps account menu strictly click-driven', async () => {
    const chapterRender = renderWrapped(
      <AppLayout>
        <div data-testid="chapter-child">Chapter content</div>
      </AppLayout>,
      '/chapter/ch-1'
    );

    expect(screen.getByTestId('chapter-child')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Account menu' })).not.toBeInTheDocument();
    chapterRender.unmount();

    renderWrapped(
      <AppLayout>
        <div>Dashboard child</div>
      </AppLayout>,
      '/dashboard'
    );

    const accountBtn = await screen.findByRole('button', { name: 'Account menu' });
    fireEvent.pointerEnter(accountBtn);
    expect(accountBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/Sign out/i)).not.toBeInTheDocument();

    fireEvent.keyDown(accountBtn, { key: 'Enter' });
    expect(await screen.findByText(/Sign out/i)).toBeInTheDocument();
  });

  it('ReferralsPage renders dynamic reward_amount_inr and min_withdrawal_inr from backend instead of hardcoded ₹100', async () => {
    renderWrapped(<ReferralsPage />, '/referrals');

    expect(await screen.findByText(/earn ₹75 for each friend/i)).toBeInTheDocument();
    expect(screen.getByText(/Minimum withdrawal is ₹200/i)).toBeInTheDocument();
    expect(screen.getByText(/Earn ₹125 more to unlock withdrawals/i)).toBeInTheDocument();
  });

  it('AppLayout strips /apprenticeship and /apprenticeships from CMS careerNav & primaryNav', async () => {
    mockApiGet.mockImplementation(async (url: string) => {
      if (url === '/cms/pages') {
        return {
          pages: {
            site_shell: {
              page_key: 'site_shell',
              route_path: '*',
              title: 'Global Shell',
              category: 'Global Shell & Auth',
              description: null,
              is_enabled: true,
              content_json: {
                brandName: 'Forge',
                primaryNav: [
                  { to: '/dashboard', label: 'Home' },
                  { to: '/apprenticeships', label: 'Apprenticeships' },
                ],
                careerNav: [
                  { to: '/jobs', label: 'Jobs' },
                  { to: '/apprenticeship', label: 'Apprenticeships' },
                  { to: '/resume', label: 'Resume' },
                ],
              },
            },
          },
        };
      }
      return {};
    });

    renderWrapped(
      <AppLayout>
        <div>Nav test body</div>
      </AppLayout>,
      '/dashboard'
    );

    expect((await screen.findAllByRole('link', { name: 'Jobs' })).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Apprenticeships' })).not.toBeInTheDocument();
    expect(document.querySelector('a[href="/apprenticeship"]')).toBeNull();
    expect(document.querySelector('a[href="/apprenticeships"]')).toBeNull();
  });

  it('HeroCarousel handles external links & same-page fallback, and PartnerMarquee keeps logo-only items clickable', () => {
    const originalOpen = window.open;
    const openSpy = vi.fn();
    window.open = openSpy;

    try {
      renderWrapped(
        <HeroCarousel
          slides={[
            {
              id: 'ext-slide',
              title: 'External Launch',
              subtitle: 'Docs & guides',
              buttonText: 'Open Docs',
              buttonLink: 'https://example.com/docs',
              image: '',
              bgColor: 'from-blue-600 to-blue-800',
            },
          ]}
        />,
        '/courses'
      );

      const cta = screen.getByRole('button', { name: /Open Docs/i });
      fireEvent.click(cta);
      expect(openSpy).toHaveBeenCalledWith('https://example.com/docs', '_blank', 'noopener,noreferrer');
    } finally {
      window.open = originalOpen;
    }

    const onPartnerClick = vi.fn();
    renderWrapped(
      <PartnerMarquee
        title="Trusted companies"
        partners={[{ name: '', logo: 'https://example.com/google.svg', courses: 0 }]}
        onPartnerClick={onPartnerClick}
      />,
      '/courses'
    );

    const partnerButtons = screen.getAllByRole('button', { name: /Partner logo/i });
    expect(partnerButtons.length).toBeGreaterThan(0);
    fireEvent.click(partnerButtons[0]);
    expect(onPartnerClick).toHaveBeenCalledTimes(1);
  });
});
