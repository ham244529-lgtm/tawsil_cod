'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const { User, Settings } = require('../models');
const { signToken, requireAuth, requireRole } = require('../middleware/auth');
const { wrap, publicUser } = require('../utils/http');
const { DomainError } = require('../utils/domain');

const router = express.Router();

/** Register a vendeur (seller). Livreurs are created by their vendeur. */
router.post('/register', wrap(async (req, res) => {
  const { name, email, phone, password, shopName } = req.body || {};
  if (!name || !email || !password || String(password).length < 6) {
    throw new DomainError(400, 'Nom, email et mot de passe (6+ caractères) requis.');
  }
  const exists = await User.findOne({ email: String(email).toLowerCase() });
  if (exists) throw new DomainError(409, 'Un compte existe déjà avec cet email.');
  const user = await User.create({
    name, email, phone: phone || '', role: 'vendeur',
    passwordHash: await bcrypt.hash(String(password), 10),
  });
  await Settings.create({ sellerId: user._id, shopName: shopName || name, shopPhone: phone || '' });
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
}));

router.post('/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const user = await User.findOne({ email: String(email || '').toLowerCase() });
  if (!user || !(await bcrypt.compare(String(password || ''), user.passwordHash))) {
    throw new DomainError(401, 'Email ou mot de passe incorrect.');
  }
  res.json({ token: signToken(user), user: publicUser(user) });
}));

router.get('/me', requireAuth, wrap(async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw new DomainError(404, 'Utilisateur introuvable.');
  res.json({ user: publicUser(user) });
}));

/** Vendeur creates a livreur account attached to his shop. */
router.post('/livreurs', requireAuth, requireRole('vendeur'), wrap(async (req, res) => {
  const { name, email, phone, password, commissionPerDelivery } = req.body || {};
  if (!name || !email || !password) throw new DomainError(400, 'Nom, email et mot de passe requis.');
  const exists = await User.findOne({ email: String(email).toLowerCase() });
  if (exists) throw new DomainError(409, 'Un compte existe déjà avec cet email.');
  const livreur = await User.create({
    name, email, phone: phone || '', role: 'livreur', sellerId: req.user.id,
    commissionPerDelivery: commissionPerDelivery ?? 20,
    passwordHash: await bcrypt.hash(String(password), 10),
  });
  res.status(201).json({ user: publicUser(livreur) });
}));

router.get('/livreurs', requireAuth, requireRole('vendeur'), wrap(async (req, res) => {
  const livreurs = await User.find({ role: 'livreur', sellerId: req.user.id }).sort({ name: 1 });
  res.json({ livreurs: livreurs.map(publicUser) });
}));

module.exports = router;
