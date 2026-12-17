'use strict';
/**
 * Finance API: ledger, balances, handovers, corrections, settlements.
 * Wassel records and reconciles money only — no wallet, no custody, no
 * transfers. A "settlement recorded" entry documents money that moved
 * outside Wassel (cash in hand, bank transfer between the parties).
 */
const express = require('express');
const crypto = require('crypto');
const { LedgerEntry, Handover, Order, User, LEDGER_TYPES } = require('../models');
const { requireAuth, requireRole, sellerIdOf } = require('../middleware/auth');
const { wrap } = require('../utils/http');
const { DomainError, round2 } = require('../utils/domain');
const v = require('../utils/validate');
const { rateLimit } = require('../utils/rateLimit');
const ledger = require('../services/ledger');

const router = express.Router();
router.use(requireAuth);

// Money-recording writes are sensitive: brake abuse per account.
const financeWriteLimit = rateLimit({
  windowMs: 15 * 60 * 1000, max: 120,
  keyFn: (req) => `finance:${req.user ? req.user.id : req.ip}`,
});

async function assertLivreurOfSeller(sellerId, livreurId) {
  const id = v.objectId(livreurId, 'Livreur');
  const livreur = await User.findOne({ _id: id, role: 'livreur', sellerId }).select('_id name');
  if (!livreur) throw new DomainError(400, 'Livreur introuvable dans ta boutique.');
  return livreur;
}

/** Ledger entries, newest first. Livreur sees only his own entries. */
router.get('/ledger', wrap(async (req, res) => {
  const filter = { sellerId: sellerIdOf(req) };
  if (req.user.role === 'livreur') filter.livreurId = req.user.id;
  else if (req.query.livreurId) filter.livreurId = v.objectId(req.query.livreurId, 'Livreur');
  if (req.query.type) {
    if (!LEDGER_TYPES.includes(req.query.type)) throw new DomainError(400, 'Type d\'écriture inconnu.');
    filter.type = req.query.type;
  }
  if (req.query.orderId) filter.orderId = v.objectId(req.query.orderId, 'Commande');
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const page = Math.max(1, Number(req.query.page) || 1);
  const [entries, total] = await Promise.all([
    LedgerEntry.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    LedgerEntry.countDocuments(filter),
  ]);
  res.json({ entries, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) });
}));

/** Balances derived from the ledger + outstanding per livreur (vendeur). */
router.get('/balances', wrap(async (req, res) => {
  if (req.user.role === 'livreur') {
    const mine = await ledger.balancesFor(sellerIdOf(req), req.user.id);
    return res.json({ balances: mine, outstandingByLivreur: [] });
  }
  const [balances, byLivreur] = await Promise.all([
    ledger.balancesFor(req.user.id),
    ledger.outstandingByLivreur(req.user.id),
  ]);
  const livreurs = await User.find({ role: 'livreur', sellerId: req.user.id }).select('name');
  const names = new Map(livreurs.map((l) => [String(l._id), l.name]));
  res.json({
    balances,
    outstandingByLivreur: byLivreur.map((b) => ({ ...b, livreurName: names.get(b.livreurId) || '' })),
  });
}));

/** Handovers list. Livreur sees his own; vendeur sees all of his shop. */
router.get('/handovers', wrap(async (req, res) => {
  const filter = { sellerId: sellerIdOf(req) };
  if (req.user.role === 'livreur') filter.livreurId = req.user.id;
  const handovers = await Handover.find(filter).sort({ createdAt: -1 }).limit(200);
  res.json({ handovers });
}));

/**
 * Report a cash handover. The livreur reports his own amount; the vendeur
 * may record a report for one of his livreurs. Confirmation is separate
 * (two-sided): reporting alone never reduces outstanding cash.
 */
router.post('/handovers', financeWriteLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const amount = v.num(b.amount, { field: 'Montant remis', required: true, max: 10_000_000 });
  const note = v.str(b.note, { field: 'Note', max: 300 });
  const clientKey = b.idempotencyKey
    ? v.str(b.idempotencyKey, { field: 'Clé d\'idempotence', max: 120 }) : null;
  let livreurId;
  if (req.user.role === 'livreur') {
    if (b.livreurId && String(b.livreurId) !== req.user.id) {
      throw new DomainError(403, 'Un livreur ne peut rapporter que son propre cash.');
    }
    livreurId = req.user.id;
  } else {
    if (!b.livreurId) throw new DomainError(400, 'Livreur requis.');
    livreurId = (await assertLivreurOfSeller(req.user.id, b.livreurId))._id;
  }
  const sellerId = sellerIdOf(req);
  if (clientKey) {
    const existing = await Handover.findOne({ sellerId, idempotencyKey: clientKey });
    if (existing) return res.json({ handover: existing, duplicate: true });
  }
  let handover;
  try {
    handover = await Handover.create({
      sellerId, livreurId, amountReported: amount, note,
      reportedBy: req.user.id, idempotencyKey: clientKey,
      orgId: await ledger.orgIdForSeller(sellerId),
    });
  } catch (err) {
    if (err && err.code === 11000 && clientKey) {
      const existing = await Handover.findOne({ sellerId, idempotencyKey: clientKey });
      if (existing) return res.json({ handover: existing, duplicate: true });
    }
    throw err;
  }
  await ledger.postEntry({
    sellerId, type: 'cash_handover', amount, livreurId,
    idempotencyKey: `handover:${handover._id}:reported`,
    createdBy: req.user.id,
    note: note || 'Cash rapporté par le livreur (à confirmer par le vendeur)',
    meta: { handoverId: String(handover._id), state: 'reported' },
  });
  res.status(201).json({ handover });
}));

/**
 * Vendeur confirms what he actually received. Only the confirmed amount
 * reduces outstanding cash; a mismatch posts a signed discrepancy entry.
 * A livreur can never confirm his own handover.
 */
router.post('/handovers/:id/confirm', requireRole('vendeur'), financeWriteLimit, wrap(async (req, res) => {
  const id = v.objectId(req.params.id, 'Remise');
  const amount = v.num(req.body && req.body.amount, {
    field: 'Montant confirmé', required: true, max: 10_000_000,
  });
  const note = v.str(req.body && req.body.note, { field: 'Note', max: 300 });
  // Atomic claim: only a still-reported handover can be confirmed, once.
  const handover = await Handover.findOneAndUpdate(
    { _id: id, sellerId: req.user.id, status: 'reported' },
    {
      $set: {
        amountConfirmed: amount,
        status: 'confirmed',
        confirmedBy: req.user.id, confirmedAt: new Date(),
        ...(note ? { note } : {}),
      },
    },
    { new: true }
  );
  if (!handover) {
    const exists = await Handover.exists({ _id: id, sellerId: req.user.id });
    if (!exists) throw new DomainError(404, 'Remise introuvable.');
    throw new DomainError(409, 'Cette remise est déjà confirmée.');
  }
  const diff = round2(amount - handover.amountReported);
  if (diff !== 0) {
    await Handover.updateOne({ _id: handover._id }, { $set: { status: 'discrepancy' } });
    handover.status = 'discrepancy';
  }
  await ledger.postEntry({
    sellerId: req.user.id, type: 'settlement_recorded', amount,
    livreurId: handover.livreurId,
    idempotencyKey: `handover:${handover._id}:confirmed`,
    createdBy: req.user.id,
    note: 'Cash confirmé reçu par le vendeur (remise physique, enregistrement seulement)',
    meta: { kind: 'handover_confirm', handoverId: String(handover._id), reported: handover.amountReported },
  });
  if (diff !== 0) {
    await ledger.postEntry({
      sellerId: req.user.id, type: 'discrepancy', amount: diff,
      livreurId: handover.livreurId,
      idempotencyKey: `handover:${handover._id}:discrepancy`,
      createdBy: req.user.id,
      note: `Écart de remise: rapporté ${handover.amountReported} MAD, confirmé ${amount} MAD`,
      meta: { handoverId: String(handover._id), reported: handover.amountReported, confirmed: amount },
    });
  }
  res.json({ handover, discrepancy: diff });
}));

/**
 * Correction: a NEW compensating entry with a mandatory reason. The
 * original entry is never edited or deleted. Vendeur only.
 */
router.post('/corrections', requireRole('vendeur'), financeWriteLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const amount = v.num(b.amount, { field: 'Montant de correction', required: true, min: -10_000_000, max: 10_000_000 });
  if (!amount) throw new DomainError(400, 'Montant de correction non nul requis (ex: -20 ou 20).');
  const reason = v.str(b.reason, { field: 'Raison', required: true, max: 300 });
  let reversesEntryId = null;
  let orderId = null;
  let livreurId = null;
  if (b.reversesEntryId) {
    const original = await LedgerEntry.findOne({
      _id: v.objectId(b.reversesEntryId, 'Écriture'), sellerId: req.user.id,
    }).select('_id orderId livreurId');
    if (!original) throw new DomainError(404, 'Écriture d\'origine introuvable.');
    reversesEntryId = original._id;
    orderId = original.orderId;
    livreurId = original.livreurId;
  }
  if (b.orderId) {
    const order = await Order.findOne({ _id: v.objectId(b.orderId, 'Commande'), sellerId: req.user.id })
      .select('_id livreurId');
    if (!order) throw new DomainError(404, 'Commande introuvable.');
    orderId = order._id;
    if (!livreurId) livreurId = order.livreurId;
  }
  if (b.livreurId) livreurId = (await assertLivreurOfSeller(req.user.id, b.livreurId))._id;
  const clientKey = b.idempotencyKey
    ? v.str(b.idempotencyKey, { field: 'Clé d\'idempotence', max: 120 })
    : crypto.randomUUID();
  const { entry, created } = await ledger.postEntry({
    sellerId: req.user.id, type: 'correction', amount,
    orderId, livreurId, reversesEntryId,
    idempotencyKey: `correction:${req.user.id}:${clientKey}`,
    createdBy: req.user.id, note: reason,
    meta: { appliesTo: 'seller_due' },
  });
  res.status(created ? 201 : 200).json({ entry, duplicate: !created });
}));

/**
 * Record an external settlement (provider paid the seller outside Wassel,
 * e.g. bank transfer or cash). Record-only; optionally tied to an order,
 * in which case a mismatch vs seller-due posts a discrepancy.
 */
router.post('/settlements', requireRole('vendeur'), financeWriteLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const amount = v.num(b.amount, { field: 'Montant du règlement', required: true, max: 10_000_000 });
  const providerName = v.str(b.providerName, { field: 'Prestataire', max: 60 });
  const note = v.str(b.note, { field: 'Note', max: 300 });
  const clientKey = b.idempotencyKey
    ? v.str(b.idempotencyKey, { field: 'Clé d\'idempotence', max: 120 })
    : crypto.randomUUID();
  let order = null;
  if (b.orderId) {
    order = await Order.findOne({ _id: v.objectId(b.orderId, 'Commande'), sellerId: req.user.id });
    if (!order) throw new DomainError(404, 'Commande introuvable.');
  }
  if (order && (providerName || order.providerName)) {
    // Provider reported cash for this order: discrepancy-aware recording.
    if (!order.providerName && providerName) order.providerName = providerName;
    const result = await ledger.postProviderReport(order, amount, req.user.id);
    return res.status(201).json({
      entry: result.report.entry, discrepancy: result.diff, expectedDue: result.expectedDue,
    });
  }
  const { entry, created } = await ledger.postEntry({
    sellerId: req.user.id, type: 'settlement_recorded', amount,
    providerName, orderId: order ? order._id : null,
    orderNumber: order ? order.number : '',
    idempotencyKey: `settlement:${req.user.id}:${clientKey}`,
    createdBy: req.user.id,
    note: note || 'Règlement externe enregistré (argent reçu hors Wassel)',
    meta: { kind: 'provider_settlement' },
  });
  res.status(created ? 201 : 200).json({ entry, duplicate: !created });
}));

module.exports = router;
