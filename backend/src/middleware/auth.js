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
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d', algorithm: 'HS256' }
  );
}

/**
 * Verify the JWT *and* that the account still exists with the same role/seller.
 * A token alone must not keep working after the vendeur deletes a livreur or
 * changes his assignment (audit S3). One indexed lookup per request.
 */
async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new DomainError(401, 'Connexion requise.'));
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return next(new DomainError(401, 'Session expirée, reconnecte-toi.'));
  }
  try {
    const { User } = require('../models');
    const user = await User.findById(payload.sub).select('name role sellerId').lean();
    if (!user) return next(new DomainError(401, 'Compte introuvable, reconnecte-toi.'));
    req.user = {
      id: String(user._id),
      role: user.role,
      sellerId: user.role === 'vendeur' ? String(user._id) : String(user.sellerId),
      name: user.name,
    };
    return next();
  } catch (err) {
    return next(err);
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
