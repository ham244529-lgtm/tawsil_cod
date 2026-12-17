'use strict';
const express = require('express');
const cors = require('cors');
const { errorHandler } = require('./utils/http');

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN || true }));
app.use(express.json({ limit: '2mb' })); // CSV import arrives as JSON text

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'wassel-cod' }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/products', require('./routes/products'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api', require('./routes/misc')); // /scan/:code /cash/* /settings /stats/summary

app.use((req, res) => res.status(404).json({ error: 'Route introuvable.' }));
app.use(errorHandler);

module.exports = app;
