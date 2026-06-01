/**
 * Routes Layer — API route definitions
 *
 * Maps Express routes to controller methods and injects the rate-limiting
 * middleware. Async handlers are wrapped with asyncHandler so rejected promises
 * propagate to the global error handler.
 */

import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';
import {
  auditHandler,
  boostHandler,
  deploymentsHandler,
} from '../controllers/geoController.js';

const router = Router();

// Protect the compute-heavy endpoints against spam.
const writeLimiter = createRateLimiter({ windowMs: 60_000, max: 20 });
const readLimiter = createRateLimiter({ windowMs: 60_000, max: 60 });

router.get('/health', (req, res) => {
  res.status(200).json({ error: false, status: 'ok', service: 'geo-saas' });
});

router.post('/audit', writeLimiter, asyncHandler(auditHandler));
router.post('/boost', writeLimiter, asyncHandler(boostHandler));
router.get('/deployments', readLimiter, asyncHandler(deploymentsHandler));

export default router;
