'use strict';
require('dotenv').config();
const app = require('./app');
const { connectDb } = require('./config/db');

const PORT = process.env.PORT || 4000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/wassel_cod';

if (!process.env.JWT_SECRET) {
  console.error('[wassel] JWT_SECRET manquant: copie backend/.env.example vers backend/.env');
  process.exit(1);
}

connectDb(MONGO_URI)
  .then(() => app.listen(PORT, () => console.log(`[wassel] API sur http://localhost:${PORT}`)))
  .catch((err) => {
    console.error('[wassel] MongoDB inaccessible:', err.message);
    console.error('Astuce: docker compose up -d (à la racine du projet) ou MongoDB Atlas.');
    process.exit(1);
  });
