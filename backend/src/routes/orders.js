'use strict';
const express = require('express');
const { Order, Product, Settings, User, nextSeq } = require('../models');
const { requireAuth, requireRole, sellerIdOf } = require('../middleware/auth');
const { wrap } = require('../utils/http');
const {
  DomainError, assertTransition, normalizePhone, riskScore, nextRelance,
  parseCsv, toCsv, STATUS_LABELS, REFUSAL_REASONS, SOURCES, TERMINAL,
} = require('../utils/domain');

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
  const byId = /^[a-f\d]{24}$/i.test(String(idOrNumber)) ? { _id: idOrNumber } : { number: idOrNumber };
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

async function createOrder(sellerId, input, actorId) {
  const client = input.client || {};
  const phone = normalizePhone(client.phone);
  if (!client.name || !phone || !client.city) {
    throw new DomainError(400, 'Client: nom, téléphone et ville requis.');
  }
  if (!Array.isArray(input.items) || !input.items.length) {
    throw new DomainError(400, 'Au moins un produit requis.');
  }
  const items = [];
  for (const line of input.items) {
    const product = line.productId
      ? await Product.findOne({ _id: line.productId, sellerId })
      : await Product.findOne({ barcode: String(line.productCode || '').toUpperCase(), sellerId });
    if (!product) throw new DomainError(404, `Produit introuvable: ${line.productCode || line.productId}`);
    const qty = Math.max(1, Number(line.qty) || 1);
    items.push({
      productId: product._id, name: product.name, variant: product.variant,
      qty, unitPrice: product.price, unitCost: product.costPrice || 0,
    });
  }
  const settings = await Settings.findOne({ sellerId });
  let deliveryFee = input.deliveryFee;
  if (deliveryFee == null && settings) {
    const preset = (settings.cityFees || []).find(
      (c) => c.city && c.city.toLowerCase() === String(client.city).toLowerCase()
    );
    deliveryFee = preset ? preset.fee : 20;
  }
  deliveryFee = Number(deliveryFee) || 0;
  const total = items.reduce((s, i) => s + i.unitPrice * i.qty, 0) + deliveryFee;

  const history = await clientHistory(sellerId, phone);
  const risk = riskScore({
    phone, address: client.address, landmark: client.landmark, total,
    duplicateActive: history.active > 0,
    pastRefusals: history.refused, pastDelivered: history.delivered,
  });

  const seq = await nextSeq(sellerId, 'order');
  const number = `WSL-${new Date().getFullYear()}-${String(seq).padStart(6, '0')}`;
  const order = await Order.create({
    sellerId,
    livreurId: input.livreurId || null,
    number,
    client: {
      name: client.name, phone, phone2: normalizePhone(client.phone2),
      city: client.city, address: client.address || '', landmark: client.landmark || '',
    },
    source: SOURCES.includes(input.source) ? input.source : 'whatsapp',
    items, deliveryFee, total, risk,
    carrier: input.carrier || '', awb: input.awb || '',
    events: [{ by: actorId, kind: 'status', label: 'Commande créée — Nouvelle' }],
  });
  return { order, warnings: risk.reasons, history };
}

/** Stock effects of a status change. Reserve at confirmation, out at preparation,
 *  back in on return. Checked before saving so a failure changes nothing. */
async function applyStock(order, from, to) {
  const products = [];
  for (const item of order.items) {
    const p = await Product.findById(item.productId);
    if (!p) continue;
    if (to === 'confirmee' && p.stock - p.reserved < item.qty) {
      throw new DomainError(400, `Stock insuffisant pour « ${p.name} » (disponible: ${p.stock - p.reserved}).`);
    }
    products.push([p, item.qty]);
  }
  for (const [p, qty] of products) {
    if (to === 'confirmee') p.reserved += qty;
    else if (to === 'annulee' && from === 'confirmee') p.reserved = Math.max(0, p.reserved - qty);
    else if (to === 'preparee') { p.stock = Math.max(0, p.stock - qty); p.reserved = Math.max(0, p.reserved - qty); }
    else if (to === 'retour_recue') p.stock += qty;
    else continue;
    await p.save();
  }
}

router.get('/', wrap(async (req, res) => {
  const filter = visibleFilter(req);
  if (req.query.status) filter.status = req.query.status;
  if (req.query.source) filter.source = req.query.source;
  if (req.query.q) {
    const q = String(req.query.q);
    filter.$and = [{ $or: [
      { number: new RegExp(q, 'i') },
      { 'client.phone': new RegExp(normalizePhone(q) || q, 'i') },
      { 'client.name': new RegExp(q, 'i') },
      { 'client.city': new RegExp(q, 'i') },
      { awb: new RegExp(q, 'i') },
    ] }];
  }
  const orders = await Order.find(filter).sort({ createdAt: -1 }).limit(500);
  res.json({ orders });
}));

/** Confirmation queue: oldest first, age + relance info. Vendeur only. */
router.get('/confirmation-queue', requireRole('vendeur'), wrap(async (req, res) => {
  const orders = await Order.find({
    sellerId: req.user.id, status: { $in: ['nouvelle', 'injoignable'] },
  }).sort({ createdAt: 1 });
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

router.get('/client-history/:phone', wrap(async (req, res) => {
  res.json({ history: await clientHistory(sellerIdOf(req), normalizePhone(req.params.phone)) });
}));

router.post('/', requireRole('vendeur'), wrap(async (req, res) => {
  const result = await createOrder(req.user.id, req.body || {}, req.user.id);
  res.status(201).json(result);
}));

/** CSV import. Columns: clientName,phone,phone2,city,address,landmark,source,
 *  productCode,qty,deliveryFee,carrier,awb — dedupe on phone+productCode+qty active. */
router.post('/import-csv', requireRole('vendeur'), wrap(async (req, res) => {
  const rows = parseCsv((req.body && req.body.csv) || '');
  if (!rows.length) throw new DomainError(400, 'CSV vide ou en-têtes manquants.');
  let added = 0; const skipped = []; const errors = [];
  for (const [idx, r] of rows.entries()) {
    try {
      const phone = normalizePhone(r.phone);
      const dup = await Order.exists({
        sellerId: req.user.id, 'client.phone': phone,
        status: { $nin: TERMINAL },
        'items.name': { $exists: true },
      });
      const sameActive = dup && (await Order.findOne({
        sellerId: req.user.id, 'client.phone': phone, status: { $nin: TERMINAL },
      }).select('number'));
      if (sameActive && r.allowDuplicate !== '1') {
        skipped.push({ line: idx + 2, phone, reason: `Doublon actif ${sameActive.number}` });
        continue;
      }
      await createOrder(req.user.id, {
        client: {
          name: r.clientName, phone, phone2: r.phone2, city: r.city,
          address: r.address, landmark: r.landmark,
        },
        source: r.source, carrier: r.carrier, awb: r.awb,
        deliveryFee: r.deliveryFee === '' ? null : Number(r.deliveryFee),
        items: [{ productCode: r.productCode, qty: Number(r.qty) || 1 }],
      }, req.user.id);
      added++;
    } catch (e) {
      errors.push({ line: idx + 2, error: e.message });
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
    carrier: o.carrier, awb: o.awb, createdAt: o.createdAt.toISOString(),
  }));
  const csv = toCsv(rows, ['number', 'status', 'clientName', 'phone', 'city', 'address', 'landmark',
    'source', 'products', 'deliveryFee', 'total', 'cashReceived', 'carrier', 'awb', 'createdAt']);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="wassel-commandes.csv"');
  res.send(csv);
}));

router.get('/:id', wrap(async (req, res) => {
  const order = await findVisibleOrder(req, req.params.id);
  const history = await clientHistory(sellerIdOf(req), order.client.phone);
  res.json({ order, history });
}));

/** Edit carrier/AWB/livreur/address before delivery. Vendeur only. */
router.patch('/:id', requireRole('vendeur'), wrap(async (req, res) => {
  const order = await findVisibleOrder(req, req.params.id);
  if (TERMINAL.includes(order.status)) throw new DomainError(400, 'Commande terminée: modification impossible.');
  const b = req.body || {};
  if (b.carrier != null) order.carrier = b.carrier;
  if (b.awb != null) order.awb = b.awb;
  if (b.livreurId !== undefined) order.livreurId = b.livreurId || null;
  if (b.client) Object.assign(order.client, b.client);
  if (b.deliveryFee != null) {
    order.deliveryFee = Number(b.deliveryFee) || 0;
    order.total = order.items.reduce((s, i) => s + i.unitPrice * i.qty, 0) + order.deliveryFee;
  }
  await order.save();
  res.json({ order });
}));

/** The heart: status change by button or by scan. Duplicate step -> 409. */
router.post('/:id/status', wrap(async (req, res) => {
  const order = await findVisibleOrder(req, req.params.id);
  const next = req.body && req.body.status;
  assertTransition(order.status, next); // 409 duplicate, 400 illegal

  if (req.user.role === 'livreur') {
    if (!['en_livraison', 'livree', 'refusee'].includes(next)) {
      throw new DomainError(403, 'Le livreur peut seulement: prendre le colis, livrée, refusée.');
    }
    if (order.livreurId && String(order.livreurId) !== req.user.id) {
      throw new DomainError(403, 'Ce colis est assigné à un autre livreur.');
    }
    if (!order.livreurId) order.livreurId = req.user.id; // taking the parcel assigns it
  }

  const from = order.status;
  if (next === 'livree') {
    const cash = req.body.cashReceived;
    if (cash == null || Number(cash) < 0) throw new DomainError(400, 'Cash reçu requis pour marquer livrée.');
    order.cashReceived = Number(cash);
    const settings = await Settings.findOne({ sellerId: order.sellerId });
    const livreur = order.livreurId ? await User.findById(order.livreurId) : null;
    order.commission = livreur && livreur.commissionPerDelivery != null
      ? livreur.commissionPerDelivery
      : (settings ? settings.commissionPerDelivery : 20);
    order.deliveredAt = new Date();
  }
  if (next === 'refusee') {
    if (!REFUSAL_REASONS.includes(req.body.refusalReason)) {
      throw new DomainError(400, 'Raison du refus requise: ' + REFUSAL_REASONS.join(', '));
    }
    order.refusalReason = req.body.refusalReason;
  }

  await applyStock(order, from, next);
  order.status = next;
  const extra = next === 'livree' ? ` — cash reçu ${order.cashReceived} MAD`
    : next === 'refusee' ? ` — ${order.refusalReason}` : '';
  order.events.push({ by: req.user.id, kind: 'status', label: `${STATUS_LABELS[next]}${extra}` });
  await order.save();
  res.json({ order });
}));

/** Confirmation call attempt (no answer): logs it and schedules the relance. */
router.post('/:id/call-attempt', requireRole('vendeur'), wrap(async (req, res) => {
  const order = await findVisibleOrder(req, req.params.id);
  if (!['nouvelle', 'injoignable'].includes(order.status)) {
    throw new DomainError(400, 'Appels de confirmation seulement avant confirmation.');
  }
  order.callAttempts.push({ by: req.user.id, note: (req.body && req.body.note) || 'Pas de réponse' });
  order.nextRelanceAt = nextRelance(order.callAttempts.length);
  order.events.push({
    by: req.user.id, kind: 'call',
    label: `Appel de confirmation n°${order.callAttempts.length} — pas de réponse`,
  });
  await order.save();
  res.json({
    order,
    attempts: order.callAttempts.length,
    suggestInjoignable: order.callAttempts.length >= 4,
    nextRelanceAt: order.nextRelanceAt,
  });
}));

/** Delivery attempt: client absent -> reschedule, parcel stays en livraison. */
router.post('/:id/delivery-attempt', wrap(async (req, res) => {
  const order = await findVisibleOrder(req, req.params.id);
  if (order.status !== 'en_livraison') throw new DomainError(400, 'Tentative seulement en livraison.');
  if (req.user.role === 'livreur' && order.livreurId && String(order.livreurId) !== req.user.id) {
    throw new DomainError(403, 'Ce colis est assigné à un autre livreur.');
  }
  order.deliveryAttempts += 1;
  order.rescheduleDate = req.body && req.body.rescheduleDate ? new Date(req.body.rescheduleDate) : null;
  order.events.push({
    by: req.user.id, kind: 'delivery_attempt',
    label: `Tentative de livraison n°${order.deliveryAttempts} — client absent` +
      (order.rescheduleDate ? `, reporté au ${order.rescheduleDate.toISOString().slice(0, 10)}` : ''),
  });
  await order.save();
  res.json({ order });
}));

module.exports = router;
module.exports.createOrder = createOrder;
module.exports.findVisibleOrder = findVisibleOrder;
