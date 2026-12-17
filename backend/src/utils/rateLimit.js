'use strict';
/**
 * Tiny in-memory fixed-window rate limiter for auth endpoints.
 * Enough for a single-instance deployment; behind multiple instances,
 * replace with a shared store (Redis) or the reverse proxy's limiter.
 */
function rateLimit({ windowMs = 15 * 60 * 1000, max = 20, keyFn } = {}) {
  const hits = new Map(); // key -> { count, resetAt }
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, windowMs);
  if (timer.unref) timer.unref();

  return (req, res, next) => {
    const key = keyFn ? keyFn(req) : (req.ip || req.socket.remoteAddress || 'unknown');
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res.status(429).json({ error: 'Trop de tentatives. Réessaie dans quelques minutes.' });
    }
    return next();
  };
}

module.exports = { rateLimit };
