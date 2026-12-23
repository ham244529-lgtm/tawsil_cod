'use strict';
const express = require('express');
const crypto = require('crypto');
const { Order, Product, Settings, User, nextSeq } = require('../models');
const { requireAuth, requireRole, sellerIdOf } = require('../middleware/auth');
const { wrap } = require('../utils/http');
const {
  DomainError, assertTransition, normalizePhone, isValidMoroccanPhone, riskScore,
  nextRelance, parseCsv, toCsv, importFingerprint, STATUS_LABELS, REFUSAL_REASONS,
  SOURCES, STATUSES, TERMINAL, round2,
} = require('../utils/domain');
const v = require('../utils/validate');
const ledger = require('../services/ledger');

const router = express.Router();
router.use(requireAuth);

function visibleFilter(req) {
  const base = { sellerId: sellerIdOf(req) };
  if (req.user.role === 'livreur') {
    // A livreur sees his assigned orders + prepared parcels waiting to be taken.
    base.$or = [{ livreurId: req.user.id }, { livreurId: null, status: 'preparee' }];
  }
  return base;
}

async function findVisibleOrder(req, idOrNumber) {
  const key = String(idOrNumber || '');
  const byId = v.isObjectId(key) ? { _id: key } : { number: key.toUpperCase() };
  const order = await Order.findOne({ ...visibleFilter(req), ...byId });
  if (!order) throw new DomainError(404, 'Commande introuvable (ou pas à toi).');
  return order;
}

async function clientHistory(sellerId, phone) {
  const orders = await Order.find({ sellerId, 'client.phone': phone }).select('status number createdAt total');
  return {
    phone,
    total: orders.length,
    delivered: orders.filter((o) => o.status === 'livree').length,
    refused: orders.filter((o) => ['refusee', 'retour_recue'].includes(o.status)).length,
    active: orders.filter((o) => !TERMINAL.includes(o.status)).length,
  };
}

async function assertLivreurOfSeller(sellerId, livreurId) {
  if (!livreurId) return null;
  const id = v.objectId(livreurId, 'Livreur');
  const livreur = await User.findOne({ _id: id, role: 'livreur', sellerId }).select('_id');
  if (!livreur) throw new DomainError(400, 'Livreur introuvable dans ta boutique.');
  return id;
}

const PROVIDER_FIELDS = ['providerName', 'providerService', 'shipmentRef', 'trackingRef', 'providerStatus'];

/** Whitelisted external-provider fields (record-only; no carrier API). */
function providerInput(input) {
  const out = {};
  for (const f of PROVIDER_FIELDS) {
    if (input[f] != null) out[f] = v.str(input[f], { field: f, max: f.endsWith('Ref') ? 80 : 60 });
  }
  if (input.providerFee !== undefined) {
    out.providerFee = input.providerFee == null || input.providerFee === ''
      ? null : v.num(input.providerFee, { field: 'Frais prestataire', required: true });
  }
  if (input.providerReportedCash !== undefined) {
    out.providerReportedCash = input.providerReportedCash == null || input.providerReportedCash === ''
      ? null : v.num(input.providerReportedCash, { field: 'Cash rapporté par le prestataire', required: true });
  }
  // Legacy mirrors so existing UI/search keep working.
  if (out.providerName != null) out.carrier = out.providerName;
  if (out.trackingRef != null) out.awb = out.trackingRef;
  return out;
}

async function createOrder(sellerId, input, actorId) {
  const clientIn = (input && input.client) || {};
  const client = {
    name: v.str(clientIn.name, { field: 'Nom client', required: true, max: 120 }),
    phone: normalizePhone(v.str(clientIn.phone, { field: 'Téléphone', required: true, max: 20 })),
    phone2: normalizePhone(v.str(clientIn.phone2, { field: '2e téléphone', max: 20 })),
    city: v.str(clientIn.city, { field: 'Ville', required: true, max: 80 }),
    address: v.str(clientIn.address, { field: 'Adresse', max: 300 }),
    landmark: v.str(clientIn.landmark, { field: 'Repère', max: 200 }),
  };
  if (!/^\+?\d{6,15}$/.test(client.phone)) throw new DomainError(400, 'Téléphone invalide.');
  if (!Array.isArray(input.items) || !input.items.length || input.items.length > 50) {
    throw new DomainError(400, 'Au moins un produit requis (50 lignes max).');
  }
  // Aggregate duplicate lines of the same product before touching stock math.
  const byProduct = new Map();
  for (const line of input.items) {
    if (!line || typeof line !== 'object') throw new DomainError(400, 'Ligne produit invalide.');
    const qty = v.int(line.qty ?? 1, { field: 'Quantité', min: 1, max: 999, required: true });
    const product = line.productId
      ? await Product.findOne({ _id: v.objectId(line.productId, 'Produit'), sellerId })
      : await Product.findOne({
          barcode: v.str(line.productCode, { field: 'Code produit', required: true, max: 32 }).toUpperCase(),
          sellerId,
        });
    if (!product) throw new DomainError(404, `Produit introuvable: ${line.productCode || line.productId}`);
    const prev = byProduct.get(String(product._id));
    if (prev) prev.qty += qty;
    else {
      byProduct.set(String(product._id), {
        productId: product._id, name: product.name, variant: product.variant,
        qty, unitPrice: product.price, unitCost: product.costPrice || 0,
      });
    }
  }
  const items = [...byProduct.values()];

  const settings = await Settings.findOne({ sellerId });
  let deliveryFee = input.deliveryFee;
  if (deliveryFee == null && settings) {
    const preset = (settings.cityFees || []).find(
      (c) => c.city && c.city.toLowerCase() === client.city.toLowerCase()
    );
    deliveryFee = preset ? preset.fee : 20;
  }
  deliveryFee = v.num(deliveryFee ?? 0, { field: 'Frais de livraison', required: true });
  const total = round2(items.reduce((s, i) => s + i.unitPrice * i.qty, 0) + deliveryFee);

  const source = input.source == null || input.source === '' ? 'whatsapp' : String(input.source);
  if (!SOURCES.includes(source)) throw new DomainError(400, `Source inconnue: ${source}`);
  const livreurId = await assertLivreurOfSeller(sellerId, input.livreurId || null);

  const history = await clientHistory(sellerId, client.phone);
  const risk = riskScore({
    phone: client.phone, address: client.address, landmark: client.landmark, total,
    duplicateActive: history.active > 0,
    pastRefusals: history.refused, pastDelivered: history.delivered,
  });

  const seq = await nextSeq(sellerId, 'order');
  const number = `WSL-${new Date().getFullYear()}-${String(seq).padStart(6, '0')}`;
  const order = await Order.create({
    sellerId,
    livreurId,
    number,
    client,
    source,
    items, deliveryFee, total, risk,
    carrier: v.str(input.carrier, { field: 'Transporteur', max: 60 }),
    awb: v.str(input.awb, { field: 'AWB', max: 80 }),
    ...providerInput(input),
    importKey: input.importKey || null, // set only by the CSV import route
    events: [{ by: actorId, kind: 'status', label: 'Commande créée — Nouvelle' }],
  });
  return { order, warnings: risk.reasons, history };
}

/**
 * Stock plan for a transition: conditional atomic increments.
 * Each step only applies if the guard holds at update time, so concurrent
 * requests cannot reserve/restore the same unit twice (audit C2).
 */
function stockPlan(order, from, to) {
  const aggregated = new Map();
  for (const item of order.items) {
    const key = String(item.productId);
    aggregated.set(key, (aggregated.get(key) || 0) + item.qty);
  }
  const steps = [];
  for (const [productId, qty] of aggregated) {
    if (to === 'confirmee') {
      steps.push({
        productId, qty, movementType: 'reserve', inc: { reserved: qty },
        guard: { $expr: { $gte: [{ $subtract: ['$stock', '$reserved'] }, qty] } },
        fail: 'Stock insuffisant pour confirmer cette commande.',
      });
    } else if (to === 'annulee' && from === 'confirmee') {
      steps.push({
        productId, qty, movementType: 'release', inc: { reserved: -qty },
        guard: { reserved: { $gte: qty } }, fail: 'Réservation incohérente.',
      });
    } else if (to === 'preparee') {
      steps.push({
        productId, qty, movementType: 'deduct', inc: { stock: -qty, reserved: -qty },
        guard: { stock: { $gte: qty }, reserved: { $gte: qty } },
        fail: 'Stock/réservation insuffisant pour préparer.',
      });
    } else if (to === 'retour_recue') {
      steps.push({ productId, qty, movementType: 'restore', inc: { stock: qty }, guard: {}, fail: null });
    }
  }
  return steps;
}

async function applyStockPlan(sellerId, steps, ctx = {}) {
  const applied = [];
  for (const step of steps) {
    const updated = await Product.findOneAndUpdate(
      { _id: step.productId, sellerId, ...step.guard },
      { $inc: step.inc },
      { new: true }
    );
    if (!updated) {
      // Compensate what this call already applied, then fail the transition.
      for (const done of applied.reverse()) {
        const undo = {};
        for (const [k, val] of Object.entries(done.inc)) undo[k] = -val;
        await Product.updateOne({ _id: done.productId, sellerId }, { $inc: undo });
      }
      const exists = await Product.exists({ _id: step.productId, sellerId });
      throw new DomainError(400, exists
        ? (step.fail || 'Stock insuffisant.')
        : 'Produit de la commande introuvable (supprimé?).');
    }
    step.stockAfter = updated.stock;
    step.reservedAfter = updated.reserved;
    applied.push(step);
  }
  // Audit trail, recorded only once the whole plan succeeded. Idempotent
  // per order+transition+product: a retry can never double-record.
  for (const step of applied) {
    await ledger.postStockMovement({
      sellerId,
      productId: step.productId,
      type: step.movementType,
      qty: step.qty,
      stockDelta: step.inc.stock || 0,
      reservedDelta: step.inc.reserved || 0,
      stockAfter: step.stockAfter,
      reservedAfter: step.reservedAfter,
      orderId: ctx.order ? ctx.order._id : null,
      orderNumber: ctx.order ? ctx.order.number : '',
      idempotencyKey: ctx.order
        ? `order:${ctx.order._id}:${ctx.to}:${step.productId}:${step.movementType}`
        : `stock:${step.productId}:${Date.now()}:${Math.random()}`,
      createdBy: ctx.actorId || null,
      note: ctx.order ? `Commande ${ctx.order.number} → ${STATUS_LABELS[ctx.to] || ctx.to}` : '',
    });
  }
}

/**
 * The heart: one status transition, safe under double-tap / double scan /
 * concurrent retries.
 * 1. Validate transition + payload.  2. Atomically CLAIM it: conditional
 *    update filtered on the expected current status — only one caller wins,
 *    the loser gets 409 and cash/stock are never doubled.
 * 3. Apply conditional stock increments; on failure, compensate stock and
 *    roll the claim back (with an honest history event).
 * Standalone MongoDB has no multi-document transactions; this pattern is
 * the equivalent guarantee for single-order transitions.
 */
async function transitionOrder(req, order, next, body = {}) {
  const from = order.status;
  if (from === next) {
    // Self-healing retry: if a previous attempt claimed the status but died
    // before posting ledger entries, this duplicate scan re-posts them
    // idempotently (unique keys) before answering 409.
    if (next === 'livree' && order.cashReceived != null) await ledger.postDelivery(order, req.user.id);
    if (next === 'en_livraison') await ledger.postExpected(order, req.user.id);
    if (next === 'refusee') await ledger.postRefusal(order, req.user.id);
  }
  assertTransition(from, next); // 409 duplicate, 400 illegal

  const set = { status: next };
  if (req.user.role === 'livreur') {
    if (!['en_livraison', 'livree', 'refusee'].includes(next)) {
      throw new DomainError(403, 'Le livreur peut seulement: prendre le colis, livrée, refusée.');
    }
    if (order.livreurId && String(order.livreurId) !== req.user.id) {
      throw new DomainError(403, 'Ce colis est assigné à un autre livreur.');
    }
    if (!order.livreurId) set.livreurId = req.user.id; // taking the parcel assigns it
  }
  if (next === 'livree') {
    set.cashReceived = v.num(body.cashReceived, { field: 'Cash reçu', required: true });
    const settings = await Settings.findOne({ sellerId: order.sellerId });
    const livreurId = set.livreurId || order.livreurId;
    const livreur = livreurId ? await User.findById(livreurId).select('commissionPerDelivery') : null;
    set.commission = livreur && livreur.commissionPerDelivery != null
      ? livreur.commissionPerDelivery
      : (order.providerFee != null
        ? order.providerFee // external provider: his fee is the commission recorded
        : (settings ? settings.commissionPerDelivery : 20));
    set.deliveredAt = new Date();
  }
  if (next === 'refusee') {
    if (!REFUSAL_REASONS.includes(body.refusalReason)) {
      throw new DomainError(400, 'Raison du refus requise: ' + REFUSAL_REASONS.join(', '));
    }
    set.refusalReason = body.refusalReason;
    set.refusedAt = new Date();
  }

  const extra = next === 'livree' ? ` — cash reçu ${set.cashReceived} MAD`
    : next === 'refusee' ? ` — ${set.refusalReason}` : '';
  const claimFilter = { _id: order._id, sellerId: order.sellerId, status: from };
  if (req.user.role === 'livreur') {
    claimFilter.$or = [{ livreurId: req.user.id }, { livreurId: null }];
  }
  const claimed = await Order.findOneAndUpdate(
    claimFilter,
    { $set: set, $push: { events: { by: req.user.id, kind: 'status', label: `${STATUS_LABELS[next]}${extra}` } } },
    { new: true }
  );
  if (!claimed) {
    const current = await Order.findById(order._id).select('status');
    if (current && current.status === next) {
      throw new DomainError(409, `Déjà « ${STATUS_LABELS[next]} » — scan en double bloqué.`);
    }
    throw new DomainError(409, 'La commande vient de changer de statut, recharge la page.');
  }

  try {
    await applyStockPlan(order.sellerId, stockPlan(order, from, next),
      { order: claimed, to: next, actorId: req.user.id });
  } catch (err) {
    // Roll the claim back so no partial update survives.
    const rollback = { status: from };
    if (next === 'livree') { rollback.cashReceived = null; rollback.commission = null; rollback.deliveredAt = null; }
    if (next === 'refusee') { rollback.refusalReason = null; rollback.refusedAt = null; }
    if (set.livreurId && !order.livreurId) rollback.livreurId = null;
    await Order.findOneAndUpdate(
      { _id: order._id, status: next },
      {
        $set: rollback,
        $push: { events: { by: req.user.id, kind: 'note', label: `Transition vers ${STATUS_LABELS[next]} annulée: ${err.message}` } },
      }
    );
    throw err;
  }
  // Money records (idempotent). Wassel records/reconciles; it holds no funds.
  const fresh = await Order.findById(order._id);
  if (next === 'en_livraison') await ledger.postExpected(fresh, req.user.id);
  if (next === 'livree') await ledger.postDelivery(fresh, req.user.id);
  if (next === 'refusee') await ledger.postRefusal(fresh, req.user.id);
  return fresh;
}

router.get('/', wrap(async (req, res) => {
  const filter = visibleFilter(req);
  if (req.query.status) {
    if (!STATUSES.includes(req.query.status)) throw new DomainError(400, 'Statut inconnu.');
    filter.status = req.query.status;
  }
  if (req.query.source) {
    if (!SOURCES.includes(req.query.source)) throw new DomainError(400, 'Source inconnue.');
    filter.source = req.query.source;
  }
  if (req.query.q) {
    const q = v.escapeRegExp(String(req.query.q).slice(0, 80));
    filter.$and = [{ $or: [
      { number: new RegExp(q, 'i') },
      { 'client.phone': new RegExp(v.escapeRegExp(normalizePhone(req.query.q) || String(req.query.q).slice(0, 80)), 'i') },
      { 'client.name': new RegExp(q, 'i') },
      { 'client.city': new RegExp(q, 'i') },
      { awb: new RegExp(q, 'i') },
      { trackingRef: new RegExp(q, 'i') },
      { shipmentRef: new RegExp(q, 'i') },
      { providerName: new RegExp(q, 'i') },
    ] }];
  }
  const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(500);
  res.json({ orders });
}));

/** Confirmation queue: oldest first, age + relance info. Vendeur only. */
router.get('/confirmation-queue', requireRole('vendeur'), wrap(async (req, res) => {
  const orders = await Order.find({
    sellerId: req.user.id, status: { $in: ['nouvelle', 'injoignable'] },
  }).sort({ createdAt: 1 }).limit(500);
  const now = Date.now();
  res.json({
    queue: orders.map((o) => ({
      ...o.toObject(),
      ageHours: Math.round(((now - o.createdAt.getTime()) / 3600000) * 10) / 10,
      waitingAlert: now - o.createdAt.getTime() > 24 * 3600 * 1000,
      attempts: o.callAttempts.length,
    })),
  });
}));

/** Private client history: vendeur only (livreur does not need phone history). */
router.get('/client-history/:phone', requireRole('vendeur'), wrap(async (req, res) => {
  res.json({ history: await clientHistory(sellerIdOf(req), normalizePhone(req.params.phone)) });
}));

router.post('/', requireRole('vendeur'), wrap(async (req, res) => {
  const b = req.body || {};
  // Whitelist: importKey and other internals can never come from the client.
  const result = await createOrder(req.user.id, {
    client: b.client, items: b.items, source: b.source, carrier: b.carrier,
    awb: b.awb, deliveryFee: b.deliveryFee, livreurId: b.livreurId,
    providerName: b.providerName, providerService: b.providerService,
    shipmentRef: b.shipmentRef, trackingRef: b.trackingRef,
    providerFee: b.providerFee, providerStatus: b.providerStatus,
  }, req.user.id);
  res.status(201).json(result);
}));

/** CSV import. Columns: clientName,phone,phone2,city,address,landmark,source,
 *  productCode,qty,deliveryFee,carrier,awb[,allowDuplicate]
 *  Dedupe by content fingerprint (unique index): importing the same file
 *  twice adds nothing the second time. Invalid rows are reported, not coerced. */
router.post('/import-csv', requireRole('vendeur'), wrap(async (req, res) => {
  const csv = req.body && req.body.csv;
  if (typeof csv !== 'string' || !csv.trim()) throw new DomainError(400, 'CSV vide ou en-têtes manquants.');
  const rows = parseCsv(csv);
  if (!rows.length) throw new DomainError(400, 'CSV vide ou en-têtes manquants.');
  if (rows.length > 1000) throw new DomainError(400, 'CSV trop grand: 1000 lignes max par import.');
  let added = 0; const skipped = []; const errors = [];
  for (const [idx, r] of rows.entries()) {
    const line = idx + 2;
    try {
      const phone = normalizePhone(r.phone || '');
      if (!r.clientName || !r.city || !r.productCode) {
        throw new DomainError(400, 'clientName, city et productCode requis.');
      }
      if (!isValidMoroccanPhone(phone)) throw new DomainError(400, `Téléphone marocain invalide: ${r.phone || ''}`);
      const qty = v.int(r.qty === '' || r.qty == null ? 1 : r.qty, { field: 'Quantité', min: 1, max: 999, required: true });
      const deliveryFee = r.deliveryFee === '' || r.deliveryFee == null
        ? null : v.num(r.deliveryFee, { field: 'Frais de livraison', required: true });
      let importKey = importFingerprint([
        phone, String(r.productCode).toUpperCase(), qty, r.clientName, r.city,
        deliveryFee == null ? '' : deliveryFee,
      ]);
      if (r.allowDuplicate === '1') importKey += ':' + crypto.randomUUID();
      const already = await Order.exists({ sellerId: req.user.id, importKey });
      if (already) {
        skipped.push({ line, phone, reason: 'Déjà importée (même ligne de CSV)' });
        continue;
      }
      await createOrder(req.user.id, {
        client: {
          name: r.clientName, phone, phone2: r.phone2, city: r.city,
          address: r.address, landmark: r.landmark,
        },
        source: r.source || 'autre', carrier: r.carrier, awb: r.awb,
        providerName: r.providerName || r.carrier, providerService: r.providerService,
        shipmentRef: r.shipmentRef, trackingRef: r.trackingRef || r.awb,
        providerFee: r.providerFee === '' || r.providerFee == null ? undefined : r.providerFee,
        deliveryFee,
        items: [{ productCode: r.productCode, qty }],
        importKey,
      }, req.user.id);
      added++;
    } catch (e) {
      if (e && e.code === 11000) skipped.push({ line, phone: r.phone || '', reason: 'Déjà importée (même ligne de CSV)' });
      else errors.push({ line, error: e.message });
    }
  }
  res.json({ added, skipped, errors });
}));

router.get('/export.csv', requireRole('vendeur'), wrap(async (req, res) => {
  const orders = await Order.find({ sellerId: req.user.id }).sort({ createdAt: -1 }).limit(2000);
  const rows = orders.map((o) => ({
    number: o.number, status: o.status, clientName: o.client.name, phone: o.client.phone,
    city: o.client.city, address: o.client.address, landmark: o.client.landmark,
    source: o.source, products: o.items.map((i) => `${i.name} x${i.qty}`).join(' + '),
    deliveryFee: o.deliveryFee, total: o.total, cashReceived: o.cashReceived ?? '',
    carrier: o.carrier, awb: o.awb,
    providerName: o.providerName || '', providerService: o.providerService || '',
    shipmentRef: o.shipmentRef || '', trackingRef: o.trackingRef || '',
    providerFee: o.providerFee ?? '', providerReportedCash: o.providerReportedCash ?? '',
    providerStatus: o.providerStatus || '', createdAt: o.createdAt.toISOString(),
  }));
  const csv = toCsv(rows, ['number', 'status', 'clientName', 'phone', 'city', 'address', 'landmark',
    'source', 'products', 'deliveryFee', 'total', 'cashReceived', 'carrier', 'awb',
    'providerName', 'providerService', 'shipmentRef', 'trackingRef', 'providerFee',
    'providerReportedCash', 'providerStatus', 'createdAt']);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="wassel-commandes.csv"');
  res.send(csv);
}));

router.get('/:id', wrap(async (req, res) => {
  const order = await findVisibleOrder(req, req.params.id);
  const history = req.user.role === 'vendeur'
    ? await clientHistory(sellerIdOf(req), order.client.phone) : null;
  res.json({ order, history });
}));

/** Edit carrier/AWB/livreur/address before delivery. Vendeur only, whitelisted. */
router.patch('/:id', requireRole('vendeur'), wrap(async (req, res) => {
  const order = await findVisibleOrder(req, req.params.id);
  const b = req.body || {};
  const set = { ...providerInput(b) };
  if (b.carrier != null) set.carrier = v.str(b.carrier, { field: 'Transporteur', max: 60 });
  if (b.awb != null) set.awb = v.str(b.awb, { field: 'AWB', max: 80 });
  if (TERMINAL.includes(order.status)) {
    // After delivery only provider recording may change (reported cash etc.).
    const providerOnly = [...PROVIDER_FIELDS, 'providerFee', 'providerReportedCash', 'carrier', 'awb'];
    const extra = Object.keys(b).filter((k) => !providerOnly.includes(k));
    if (extra.length) {
      throw new DomainError(400, 'Commande terminée: seul l\'enregistrement prestataire peut changer.');
    }
  }
  if (b.livreurId !== undefined) set.livreurId = await assertLivreurOfSeller(req.user.id, b.livreurId || null);
  if (b.client && typeof b.client === 'object') {
    const c = { ...order.client.toObject() };
    if (b.client.name != null) c.name = v.str(b.client.name, { field: 'Nom client', required: true, max: 120 });
    if (b.client.phone != null) c.phone = normalizePhone(v.str(b.client.phone, { field: 'Téléphone', required: true, max: 20 }));
    if (b.client.phone2 != null) c.phone2 = normalizePhone(v.str(b.client.phone2, { field: '2e téléphone', max: 20 }));
    if (b.client.city != null) c.city = v.str(b.client.city, { field: 'Ville', required: true, max: 80 });
    if (b.client.address != null) c.address = v.str(b.client.address, { field: 'Adresse', max: 300 });
    if (b.client.landmark != null) c.landmark = v.str(b.client.landmark, { field: 'Repère', max: 200 });
    set.client = c;
  }
  if (b.deliveryFee != null) {
    set.deliveryFee = v.num(b.deliveryFee, { field: 'Frais de livraison', required: true });
    set.total = round2(order.items.reduce((s, i) => s + i.unitPrice * i.qty, 0) + set.deliveryFee);
  }
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, sellerId: req.user.id }, { $set: set }, { new: true, runValidators: true }
  );
  // Provider reported cash: record it in the ledger + discrepancy if any.
  let providerReport = null;
  if (set.providerReportedCash != null
      && set.providerReportedCash !== order.providerReportedCash) {
    providerReport = await ledger.postProviderReport(updated, set.providerReportedCash, req.user.id);
  }
  res.json({
    order: updated,
    ...(providerReport
      ? { providerDiscrepancy: providerReport.diff, providerExpectedDue: providerReport.expectedDue }
      : {}),
  });
}));

/** The heart: status change by button or by scan. Duplicate step -> 409. */
router.post('/:id/status', wrap(async (req, res) => {
  const order = await findVisibleOrder(req, req.params.id);
  const updated = await transitionOrder(req, order, req.body && req.body.status, req.body || {});
  res.json({ order: updated });
}));

/** Confirmation call attempt (no answer): logs it and schedules the relance. */
router.post('/:id/call-attempt', requireRole('vendeur'), wrap(async (req, res) => {
  const order = await findVisibleOrder(req, req.params.id);
  const note = v.str(req.body && req.body.note, { field: 'Note', max: 200 }) || 'Pas de réponse';
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, sellerId: req.user.id, status: { $in: ['nouvelle', 'injoignable'] } },
    {
      $push: {
        callAttempts: { by: req.user.id, note },
        events: { by: req.user.id, kind: 'call', label: 'Appel de confirmation — pas de réponse' },
      },
    },
    { new: true }
  );
  if (!updated) throw new DomainError(400, 'Appels de confirmation seulement avant confirmation.');
  updated.nextRelanceAt = nextRelance(updated.callAttempts.length);
  await updated.save();
  res.json({
    order: updated,
    attempts: updated.callAttempts.length,
    suggestInjoignable: updated.callAttempts.length >= 4,
    nextRelanceAt: updated.nextRelanceAt,
  });
}));

/** Delivery attempt: client absent -> reschedule, parcel stays en livraison. */
router.post('/:id/delivery-attempt', wrap(async (req, res) => {
  const order = await findVisibleOrder(req, req.params.id);
  if (req.user.role === 'livreur' && order.livreurId && String(order.livreurId) !== req.user.id) {
    throw new DomainError(403, 'Ce colis est assigné à un autre livreur.');
  }
  let rescheduleDate = null;
  if (req.body && req.body.rescheduleDate) {
    rescheduleDate = new Date(req.body.rescheduleDate);
    if (Number.isNaN(rescheduleDate.getTime())) throw new DomainError(400, 'Date de report invalide.');
  }
  const filter = { _id: order._id, sellerId: sellerIdOf(req), status: 'en_livraison' };
  if (req.user.role === 'livreur') filter.$or = [{ livreurId: req.user.id }, { livreurId: null }];
  const updated = await Order.findOneAndUpdate(
    filter,
    {
      $inc: { deliveryAttempts: 1 },
      $set: { rescheduleDate },
      $push: {
        events: {
          by: req.user.id, kind: 'delivery_attempt',
          label: 'Tentative de livraison — client absent' +
            (rescheduleDate ? `, reporté au ${rescheduleDate.toISOString().slice(0, 10)}` : ''),
        },
      },
    },
    { new: true }
  );
  if (!updated) throw new DomainError(400, 'Tentative seulement en livraison.');
  res.json({ order: updated });
}));

module.exports = router;
module.exports.createOrder = createOrder;
module.exports.findVisibleOrder = findVisibleOrder;
module.exports.transitionOrder = transitionOrder;
module.exports.stockPlan = stockPlan;
module.exports.applyStockPlan = applyStockPlan;
