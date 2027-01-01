import { Router } from 'express';
import { CmsService } from './cms.service';
import logger from '../../config/logger';

const router = Router();

/**
 * GET /api/cms/pages
 * Public batch fetch of all editable CMS pages for web client hydration.
 */
router.get('/pages', async (_req, res) => {
  try {
    const pages = await CmsService.listPublicPages();
    res.json({ pages });
  } catch (err) {
    logger.error('GET /cms/pages error:', err);
    res.status(500).json({ error: 'Failed to load CMS pages' });
  }
});

/**
 * GET /api/cms/pages/:pageKey
 * Public fetch for one CMS page entry.
 */
router.get('/pages/:pageKey', async (req, res) => {
  try {
    const page = await CmsService.getPublicPage(req.params.pageKey);
    if (!page) {
      return res.status(404).json({ error: 'CMS page not found' });
    }
    res.json(page);
  } catch (err) {
    logger.error('GET /cms/pages/:pageKey error:', err);
    res.status(500).json({ error: 'Failed to load CMS page' });
  }
});

export default router;
