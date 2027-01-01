import request from 'supertest';
import { createSupabaseChainMock } from './helpers/supabaseChainMock';

const { supabase: supabaseMock, mockNextResponse } = createSupabaseChainMock();
const mockPoolQuery = jest.fn();

jest.mock('../config/database', () => ({
  supabase: supabaseMock,
  pool: { query: (...args: unknown[]) => mockPoolQuery(...args), connect: jest.fn(), on: jest.fn() },
}));

jest.mock('../middleware/auth', () => ({
  optionalAuth: jest.fn((_req: unknown, _res: unknown, next: () => void) => next()),
  authenticateUser: jest.fn((req: any, _res: unknown, next: () => void) => {
    req.user = { id: '00000000-0000-0000-0000-000000000002', role: 'super_admin' };
    next();
  }),
  authenticateToken: jest.fn((_req: unknown, _res: unknown, next: () => void) => next()),
}));

jest.mock('../middleware/requireAdmin', () => ({
  requireAdmin: jest.fn((_req: unknown, _res: unknown, next: () => void) => next()),
  requireSuperAdmin: jest.fn((_req: unknown, _res: unknown, next: () => void) => next()),
}));

import app from '../app';
import redis from '../config/redis';
import { CmsService, CMS_PAGE_DEFAULTS } from '../modules/cms/cms.service';
import { ReferralsService } from '../modules/billing/services/referrals.service';

describe('Full Per-Page CMS & Dynamic Settings', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    (redis.get as jest.Mock).mockResolvedValue(null);
    (redis.setex as jest.Mock).mockResolvedValue('OK');
    (redis.del as jest.Mock).mockResolvedValue(1);
    for (let i = 0; i < 10; i += 1) {
      await supabaseMock.from('_drain').single();
    }
    mockPoolQuery.mockReset();
  });

  it('ships all 15 built-in CMS page defaults and deep-merges partial DB overrides', async () => {
    expect(Object.keys(CMS_PAGE_DEFAULTS)).toHaveLength(15);
    mockPoolQuery.mockResolvedValueOnce({
      rows: [
        {
          page_key: 'dashboard',
          route_path: '/dashboard',
          title: 'Learner Home',
          category: 'Learning & Routes',
          description: 'Custom desc',
          is_enabled: true,
          content_json: {
            greetingSubtitles: { newLearner: 'Welcome aboard, custom text!' },
          },
          updated_at: '2026-12-31T08:00:00Z',
        },
        {
          page_key: 'custom_promo',
          route_path: '/promo',
          title: 'Seasonal Promo',
          category: 'Custom',
          description: 'Added in studio',
          is_enabled: true,
          content_json: { headline: 'Summer Cohort' },
          updated_at: '2026-12-31T08:00:00Z',
        },
      ],
    });

    const pages = await CmsService.listPublicPages();
    expect(pages.dashboard.content_json.greetingSubtitles.newLearner).toBe('Welcome aboard, custom text!');
    expect(pages.dashboard.content_json.greetingSubtitles.returningLearner).toBeTruthy();
    expect(pages.custom_promo.content_json.headline).toBe('Summer Cohort');
    expect(
      pages.site_shell.content_json.careerNav.some(
        (item: { to: string }) => item.to === '/apprenticeship' || item.to === '/apprenticeships'
      )
    ).toBe(false);
    expect(pages.referrals.content_json.pageDescription).toMatch(/qualifying plan/i);
  });

  it('normalizes key on upsertAdminPage and resets built-in page on resetAdminPage', async () => {
    mockPoolQuery.mockResolvedValueOnce({ rows: [] });
    mockPoolQuery.mockResolvedValueOnce({
      rows: [
        {
          page_key: 'pricing_and_billing',
          route_path: '/pricing',
          title: 'Updated Pricing',
          category: 'Career, Pricing & Campus',
          description: null,
          is_enabled: true,
          content_json: { heroTitle: 'Fair Plans' },
          updated_at: '2026-12-31T08:30:00Z',
        },
      ],
    });

    const saved = await CmsService.upsertAdminPage('Pricing & Billing', {
      title: 'Updated Pricing',
      content_json: { heroTitle: 'Fair Plans' },
    });
    expect(saved.title).toBe('Updated Pricing');
    expect(redis.del).toHaveBeenCalledWith('cms:pages:public:v1');
    expect(redis.del).toHaveBeenCalledWith('cms:page:v1:pricing___billing');

    expect(await CmsService.resetAdminPage('nonexistent_custom')).toBeNull();
  });

  it('serves GET /api/cms/pages and Admin PUT /api/admin/cms/pages/:pageKey', async () => {
    mockPoolQuery.mockResolvedValueOnce({ rows: [] });
    const pubRes = await request(app).get('/api/cms/pages');
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.pages.referrals).toBeDefined();

    mockPoolQuery.mockResolvedValueOnce({ rows: [] });
    mockPoolQuery.mockResolvedValueOnce({
      rows: [
        {
          page_key: 'referrals',
          route_path: '/referrals',
          title: 'Referrals',
          category: 'Career, Pricing & Campus',
          description: null,
          is_enabled: true,
          content_json: { pageTitle: 'Invite Classmates' },
          updated_at: '2026-12-31T09:00:00Z',
        },
      ],
    });
    const adminRes = await request(app)
      .put('/api/admin/cms/pages/referrals')
      .send({ title: 'Referrals', content_json: { pageTitle: 'Invite Classmates' } });
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.page.content_json.pageTitle).toBe('Invite Classmates');
  });

  it('exposes referral_min_withdrawal in GET /api/settings/public and enforces it in ReferralsService', async () => {
    mockPoolQuery.mockResolvedValueOnce({
      rows: [
        { key: 'referral_reward_amount', value: 75 },
        { key: 'referral_min_withdrawal', value: 200 },
        { key: 'catalog_layout', value: { sliderActive: false } },
      ],
    });

    const settingsRes = await request(app).get('/api/settings/public');
    expect(settingsRes.status).toBe(200);
    expect(settingsRes.body.referral_reward_amount).toBe(75);
    expect(settingsRes.body.referral_min_withdrawal).toBe(200);

    // requestWithdrawal fetches user balance then reads system_settings (200 INR min => 20000 paise)
    mockNextResponse({ data: { wallet_balance: 15000 }, error: null });
    mockNextResponse({
      data: [
        { key: 'referral_reward_amount', value: '75' },
        { key: 'referral_min_withdrawal', value: '200' },
      ],
      error: null,
    });
    await expect(
      ReferralsService.requestWithdrawal('00000000-0000-0000-0000-000000000001', 15000, 'student@upi')
    ).rejects.toThrow('Minimum withdrawal amount is ₹200');
  });
});
