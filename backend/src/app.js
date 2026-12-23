'use strict';
const express = require('express');
const cors = require('cors');
const { errorHandler } = require('./utils/http');

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

// Security headers (helmet-equivalent subset, no extra dependency) and
// no-store on API responses: they contain client personal data + cash.
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// CORS: explicit allowlist from env (comma-separated). Default = local Vite
// dev server only; never reflect arbitrary origins (audit S1). Same-origin
// deployments (reverse proxy / Vite proxy) don't need CORS at all.
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
  .split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors({
  origin(origin, cb) {
    if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
    return cb(null, false);
  },
}));
app.use(express.json({ limit: '2mb' })); // CSV import arrives as JSON text

app.get('/api/health', (req, res) => {
  const mongoose = require('mongoose');
  const db = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
  res.status(db === 'connected' ? 200 : 503).json({ ok: db === 'connected', app: 'wassel-cod', db });
});
const mounts = [
  ['/auth', require('./routes/auth')],
  ['/products', require('./routes/products')],
  ['/orders', require('./routes/orders')],
  ['/finance', require('./routes/finance')],
  ['', require('./routes/phase2')], // Phase 2: /company /partnerships /shipments /disputes /audit
  ['', require('./routes/misc')], // /scan/:code /cash/* /settings /stats/summary
];
for (const prefix of ['/api', '/api/v1']) { // /api/v1 alias, Phase 1 routes unbroken
  for (const [path, router] of mounts) app.use(prefix + path, router);
}

// Single-service deployment (e.g. Render free test): if the frontend build
// exists next to the backend, serve it same-origin so /api works without
// CORS. In Docker/Caddy and local dev the dist folder is absent or unused.
const fs = require('fs');
const path = require('path');
const distDir = path.join(__dirname, '..', '..', 'frontend', 'dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((req, res) => res.status(404).json({ error: 'Route introuvable.' }));
app.use(errorHandler);

module.exports = app;
