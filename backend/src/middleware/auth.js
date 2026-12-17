'use strict';
const jwt = require('jsonwebtoken');
const { DomainError } = require('../utils/domain');

function signToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      sellerId: user.role === 'vendeur' ? String(user._id) : String(user.sellerId),
      name: user.name,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new DomainError(401, 'Connexion requise.'));
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = { id: payload.sub, role: payload.role, sellerId: payload.sellerId, name: payload.name };
    return next();
  } catch {
    return next(new DomainError(401, 'Session expirée, reconnecte-toi.'));
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return next(new DomainError(403, 'Action réservée à: ' + roles.join(', ')));
    return next();
  };
}

/** The seller scope: a vendeur owns data, a livreur works inside his vendeur's data. */
function sellerIdOf(req) {
  return req.user.sellerId;
}

module.exports = { signToken, requireAuth, requireRole, sellerIdOf };
