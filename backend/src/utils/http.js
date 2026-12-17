'use strict';
const { DomainError } = require('./domain');

/** Wrap async route handlers: DomainError -> its status, anything else -> 500. */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  if (err instanceof DomainError) return res.status(err.status).json({ error: err.message });
  if (err && err.code === 11000) return res.status(409).json({ error: 'Doublon: cette valeur existe déjà.' });
  if (err && err.name === 'ValidationError') return res.status(400).json({ error: err.message });
  console.error(err);
  return res.status(500).json({ error: 'Erreur serveur.' });
}

function publicUser(u) {
  return {
    id: String(u._id), name: u.name, email: u.email, phone: u.phone,
    role: u.role, sellerId: u.sellerId ? String(u.sellerId) : String(u._id),
    commissionPerDelivery: u.commissionPerDelivery,
  };
}

module.exports = { wrap, errorHandler, publicUser };
