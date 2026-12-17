'use strict';
const mongoose = require('mongoose');

async function connectDb(uri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 20,
  });
  console.log('[wassel] MongoDB connecté');
  return mongoose.connection;
}

module.exports = { connectDb };
