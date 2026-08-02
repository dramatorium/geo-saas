/**
 * Routes Layer — API route definitions
 *
 * Maps Express routes to controller methods and injects the rate-limiting
 * middleware. Async handlers are wrapped with asyncHandler so rejected promises
 * propagate to the global error handler.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import {
  apiWriteLimiter as writeLimiter,
  apiReadLimiter as readLimiter,
} from '../middleware/rateLimiters.js';
import {
  auditHandler,
  boostHandler,
  deploymentsHandler,
} from '../controllers/geoController.js';
import { contactHandler } from '../controllers/contactController.js';

const router = Router();

router.get('/health', (req, res) => {
  res.status(200).json({ error: false, status: 'ok', service: 'geo-saas' });
});

router.post('/audit', writeLimiter, asyncHandler(auditHandler));
router.post('/boost', writeLimiter, asyncHandler(boostHandler));
router.get('/deployments', readLimiter, asyncHandler(deploymentsHandler));
// Landing #iletisim formu — oturumsuz, writeLimiter altında (IP başına 20).
router.post('/contact', writeLimiter, asyncHandler(contactHandler));

export default router;
