'use strict';
const mongoose = require('mongoose');

async function connectDb(uri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 20,
  });
  // Build unique indexes BEFORE serving traffic: idempotency keys and
  // per-seller codes rely on them; posting before they exist could
  // double-record cash under concurrency.
  const models = require('../models');
  await Promise.all(Object.values(models)
    .filter((m) => m && typeof m.init === 'function')
    .map((m) => m.init()));
  console.log('[wassel] MongoDB connecté, index prêts');
  return mongoose.connection;
}

module.exports = { connectDb };
