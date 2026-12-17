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
app.use('/api/auth', require('./routes/auth'));
app.use('/api/products', require('./routes/products'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/finance', require('./routes/finance'));
app.use('/api', require('./routes/misc')); // /scan/:code /cash/* /settings /stats/summary

app.use((req, res) => res.status(404).json({ error: 'Route introuvable.' }));
app.use(errorHandler);

module.exports = app;
