'use strict';
require('dotenv').config();
const mongoose = require('mongoose');
const app = require('./app');
const { connectDb } = require('./config/db');

const PORT = process.env.PORT || 4000;
const isProd = process.env.NODE_ENV === 'production';
const MONGO_URI = process.env.MONGO_URI || (isProd ? '' : 'mongodb://127.0.0.1:27017/wassel_cod');

function fail(message) {
  console.error(`[wassel] ${message}`);
  process.exit(1);
}

if (!process.env.JWT_SECRET) {
  fail('JWT_SECRET manquant: copie backend/.env.example vers backend/.env');
}
if (isProd && (process.env.JWT_SECRET.length < 32 || /change[-_ ]?me|demo|example/i.test(process.env.JWT_SECRET))) {
  fail('JWT_SECRET faible ou placeholder: 32+ caractères aléatoires requis en production.');
}
if (!MONGO_URI) fail('MONGO_URI manquant en production.');

connectDb(MONGO_URI)
  .then(() => {
    const server = app.listen(PORT, () => console.log(`[wassel] API sur http://localhost:${PORT}`));
    const shutdown = (signal) => {
      console.log(`[wassel] ${signal}: arrêt propre…`);
      server.close(async () => { await mongoose.disconnect(); process.exit(0); });
      setTimeout(() => process.exit(1), 10000).unref();
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  })
  .catch((err) => {
    console.error('[wassel] MongoDB inaccessible:', err.message);
    console.error('Astuce: docker compose up -d (à la racine du projet) ou MongoDB Atlas.');
    process.exit(1);
  });
