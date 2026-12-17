'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const { User, Settings } = require('../models');
const { signToken, requireAuth, requireRole } = require('../middleware/auth');
const { wrap, publicUser } = require('../utils/http');
const { DomainError } = require('../utils/domain');
const v = require('../utils/validate');
const { rateLimit } = require('../utils/rateLimit');
const { ensureOrgForUser, ensureSellerOrg, ensureMembership, publicOrg } = require('../services/org');

const router = express.Router();

// Credential-stuffing brake: per IP+email for login, per IP for register.
const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000, max: 20,
  keyFn: (req) => `${req.ip || 'unknown'}:${String((req.body && req.body.email) || '').toLowerCase()}`,
});
const registerLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 20 });

// Compared against when the email is unknown, so login timing does not
// reveal whether an account exists.
const DUMMY_HASH = bcrypt.hashSync('wassel-dummy-password-for-timing', 10);

/** Register a vendeur (seller). Livreurs are created by their vendeur. */
router.post('/register', registerLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const name = v.str(b.name, { field: 'Nom', required: true, max: 120 });
  const email = v.email(b.email);
  const phone = v.str(b.phone, { field: 'Téléphone', max: 20 });
  const shopName = v.str(b.shopName, { field: 'Nom de la boutique', max: 120 });
  const password = v.password(b.password);
  const exists = await User.findOne({ email });
  if (exists) throw new DomainError(409, 'Un compte existe déjà avec cet email.');
  const user = await User.create({
    name, email, phone, role: 'vendeur',
    passwordHash: await bcrypt.hash(password, 10),
  });
  try {
    await Settings.create({ sellerId: user._id, shopName: shopName || name, shopPhone: phone });
  } catch (err) {
    await User.deleteOne({ _id: user._id }); // no orphan account without settings
    throw err;
  }
  const { organization, membership } = await ensureOrgForUser(user);
  res.status(201).json({
    token: signToken(user), user: publicUser(user),
    organization: publicOrg(organization, membership),
  });
}));

router.post('/login', loginLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  const password = typeof b.password === 'string' ? b.password : '';
  const user = email ? await User.findOne({ email }) : null;
  const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !ok) throw new DomainError(401, 'Email ou mot de passe incorrect.');
  const { organization, membership } = await ensureOrgForUser(user); // lazy backfill
  res.json({
    token: signToken(user), user: publicUser(user),
    organization: publicOrg(organization, membership),
  });
}));

router.get('/me', requireAuth, wrap(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw new DomainError(404, 'Utilisateur introuvable.');
  const { organization, membership } = await ensureOrgForUser(user); // lazy backfill
  res.json({ user: publicUser(user), organization: publicOrg(organization, membership) });
}));

/** Vendeur creates a livreur account attached to his shop. */
router.post('/livreurs', requireAuth, requireRole('vendeur'), wrap(async (req, res) => {
  const b = req.body || {};
  const name = v.str(b.name, { field: 'Nom', required: true, max: 120 });
  const email = v.email(b.email);
  const phone = v.str(b.phone, { field: 'Téléphone', max: 20 });
  const password = v.password(b.password);
  const commissionPerDelivery = v.num(b.commissionPerDelivery, {
    field: 'Commission', min: 0, max: 100000, fallback: 20,
  });
  const exists = await User.findOne({ email });
  if (exists) throw new DomainError(409, 'Un compte existe déjà avec cet email.');
  const livreur = await User.create({
    name, email, phone, role: 'livreur', sellerId: req.user.id,
    commissionPerDelivery,
    passwordHash: await bcrypt.hash(password, 10),
  });
  const seller = await User.findById(req.user.id).select('name role');
  const org = await ensureSellerOrg(seller);
  await ensureMembership(livreur._id, org._id, 'livreur');
  res.status(201).json({ user: publicUser(livreur) });
}));

router.get('/livreurs', requireAuth, requireRole('vendeur'), wrap(async (req, res) => {
  const livreurs = await User.find({ role: 'livreur', sellerId: req.user.id }).sort({ name: 1 });
  res.json({ livreurs: livreurs.map(publicUser) });
}));

module.exports = router;
