import { Router, Request, Response } from 'express';
import { authenticateUser, optionalAuth } from '../../../middleware/auth';
import logger from '../../../config/logger';
import { RoutesService } from '../services/routes.service';

const router = Router();

/**
 * GET /api/routes
 * Public catalog of career tracks (Backend active, others Coming soon).
 */
router.get('/', async (_req: Request, res: Response) => {
  try {
    const routes = await RoutesService.listRoutes();
    res.json({ routes });
  } catch (err) {
    logger.error('Failed to list learning routes:', err);
    res.status(500).json({ error: 'Failed to load learning routes' });
  }
});

/**
 * PUT /api/routes/nodes/:nodeId/status
 * Lets signed-in learners mark interactive roadmap/stepping-path nodes todo | in_progress | completed.
 */
router.put('/nodes/:nodeId/status', authenticateUser, async (req: any, res: Response) => {
  try {
    const userId = req.user?.id;
    const nodeId = String(req.params.nodeId || '').trim();
    const status = String(req.body?.status || 'completed').trim().toLowerCase();
    if (!['todo', 'in_progress', 'completed'].includes(status)) {
      return res.status(400).json({ error: "status must be 'todo', 'in_progress', or 'completed'" });
    }
    const row = await RoutesService.setUserNodeStatus(userId, nodeId, status as 'todo' | 'in_progress' | 'completed');
    res.json({ progress: row });
  } catch (err) {
    logger.error('Failed to update route node status:', err);
    res.status(500).json({ error: 'Failed to save topic status' });
  }
});

/**
 * GET /api/routes/:slug
 * Route detail with courses, ordered chapters, linked project contract/stages,
 * and merged user progress if authenticated.
 */
router.get('/:slug', optionalAuth, async (req: any, res: Response) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const userId = req.user?.id || null;
    const data = await RoutesService.getRouteBySlug(slug, userId);
    if (!data) {
      return res.status(404).json({ error: 'Learning route not found' });
    }
    res.json(data);
  } catch (err) {
    logger.error('Failed to get learning route detail:', err);
    res.status(500).json({ error: 'Failed to load learning route' });
  }
});

export default router;
