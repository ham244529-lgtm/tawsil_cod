'use strict';
const { DomainError } = require('./domain');

/** Wrap async route handlers: DomainError -> its status, anything else -> 500. */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  if (err instanceof DomainError) return res.status(err.status).json({ error: err.message });
  if (err && err.code === 11000) return res.status(409).json({ error: 'Doublon: cette valeur existe déjà.' });
  if (err && err.name === 'CastError') return res.status(400).json({ error: 'Identifiant invalide.' });
  if (err && err.name === 'ValidationError') {
    const first = Object.values(err.errors || {})[0];
    return res.status(400).json({ error: first ? first.message : 'Données invalides.' });
  }
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Requête trop volumineuse.' });
  if (err && err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ error: 'JSON invalide.' });
  }
  // Log server-side with context, answer generically: no stack, no secrets.
  console.error(`[wassel] ${req.method} ${req.originalUrl} ->`, err && err.message);
  return res.status(500).json({ error: 'Erreur serveur.' });
}

function publicUser(u) {
  return {
    id: String(u._id), name: u.name, email: u.email, phone: u.phone,
    role: u.role, sellerId: u.sellerId ? String(u.sellerId) : (u.role === 'vendeur' ? String(u._id) : null),
    active: u.active !== false,
    commissionPerDelivery: u.commissionPerDelivery,
  };
}

module.exports = { wrap, errorHandler, publicUser };
