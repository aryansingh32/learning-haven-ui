import { NextFunction, Router, Request, Response } from 'express';
import { optionalAuth } from '../../../middleware/auth';
import logger from '../../../config/logger';
import { RoutesService } from '../services/routes.service';

const router = Router();

/**
 * Dynamic admin-controlled gate for unified Forge Folio (Pattern Cards + Notes).
 * Free for all learners by default; requires an active paid plan only when an admin
 * sets `folio_access_mode` to `'premium'`.
 */
export async function requireFolioAccess(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = (req as any).user?.id || null;
    const access = await RoutesService.checkFolioAccess(userId);
    if (access.allowed) {
      return next();
    }
    return res.status(403).json({
      success: false,
      error: {
        code: 'ENTITLEMENT_DENIED',
        message: 'Forge Folio is currently set to Pro access by your platform administrator.',
      },
      upgradeRequired: true,
      access,
    });
  } catch (err) {
    logger.error('Folio access check error:', err);
    return next();
  }
}

/**
 * GET /api/folio?q=... (also mounted at /api/spellbook)
 * Returns unified Folio pattern cards, access policy state, and user course summaries.
 */
router.get('/', optionalAuth, async (req: any, res: Response) => {
  try {
    const userId = req.user?.id || null;
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const payload = await RoutesService.getFolioPayload(userId, q);
    res.json(payload);
  } catch (err) {
    logger.error('Failed to list Forge Folio cards:', err);
    res.status(500).json({ error: 'Failed to load Forge Folio' });
  }
});

/**
 * GET /api/folio/access
 * Public/learner query of whether Folio is currently free or admin-gated.
 */
router.get('/access', optionalAuth, async (req: any, res: Response) => {
  try {
    const userId = req.user?.id || null;
    const access = await RoutesService.checkFolioAccess(userId);
    res.json(access);
  } catch (err) {
    logger.error('Failed to check Folio access:', err);
    res.status(500).json({ error: 'Failed to load Folio access status' });
  }
});

export default router;
