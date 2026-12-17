'use strict';
const express = require('express');
const { Order, Product, Settings, CashConfirmation, User, Organization } = require('../models');
const ledger = require('../services/ledger');
const { requireAuth, requireRole, sellerIdOf } = require('../middleware/auth');
const { wrap } = require('../utils/http');
const { DomainError, cashReport, profitReport } = require('../utils/domain');
const v = require('../utils/validate');
const { findVisibleOrder } = require('./orders');

const router = express.Router();
router.use(requireAuth);

/** Scan / manual code lookup: PRD-… = product, WSL-… = order. Barcode = ID only. */
router.get('/scan/:code', wrap(async (req, res) => {
  const code = v.str(req.params.code, { field: 'Code', required: true, max: 64 }).toUpperCase();
  if (code.startsWith('PRD-')) {
    const product = await Product.findOne({ sellerId: sellerIdOf(req), barcode: code });
    if (!product) throw new DomainError(404, `Produit ${code} introuvable.`);
    const obj = product.toObject();
    obj.available = Math.max(0, obj.stock - obj.reserved);
    return res.json({ type: 'product', product: obj });
  }
  if (code.startsWith('WSL-')) {
    const order = await findVisibleOrder(req, code);
    return res.json({ type: 'order', order });
  }
  // Maybe an EAN printed by the factory.
  const byEan = await Product.findOne({ sellerId: sellerIdOf(req), ean: code });
  if (byEan) {
    const obj = byEan.toObject();
    obj.available = Math.max(0, obj.stock - obj.reserved);
    return res.json({ type: 'product', product: obj });
  }
  throw new DomainError(404, `Code inconnu: ${code}`);
}));

/** UTC offset (ms) of a timezone at a given instant, via Intl. */
function tzOffsetMs(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** [start, end) of a calendar day in Africa/Casablanca (audit C4: not UTC). */
function dayRange(dateStr) {
  const date = dateStr ? v.dateStr(dateStr) : new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const [y, m, d] = date.split('-').map(Number);
  const utcMidnight = Date.UTC(y, m - 1, d);
  const start = new Date(utcMidnight - tzOffsetMs(new Date(utcMidnight), 'Africa/Casablanca'));
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  return { date, start, end };
}

async function cashForDay(req, dateStr, livreurId) {
  const { date, start, end } = dayRange(dateStr);
  let effectiveLivreur = req.user.role === 'livreur' ? req.user.id : (livreurId || null);
  if (effectiveLivreur) {
    effectiveLivreur = v.objectId(effectiveLivreur, 'Livreur');
    if (req.user.role === 'vendeur') {
      const livreur = await User.findOne({
        _id: effectiveLivreur, role: 'livreur', sellerId: req.user.id,
      }).select('_id');
      if (!livreur) throw new DomainError(400, 'Livreur introuvable dans ta boutique.');
    }
  }
  const base = { sellerId: sellerIdOf(req), ...(effectiveLivreur ? { livreurId: effectiveLivreur } : {}) };
  const delivered = await Order.find({ ...base, status: 'livree', deliveredAt: { $gte: start, $lt: end } });
  const refusedToday = await Order.find({
    ...base, status: 'refusee', refusedAt: { $gte: start, $lt: end },
  });
  const settings = await Settings.findOne({ sellerId: sellerIdOf(req) });
  const report = cashReport([...delivered, ...refusedToday],
    settings ? settings.commissionPerDelivery : 20);
  const confirmation = await CashConfirmation.findOne({
    sellerId: sellerIdOf(req), date, livreurId: effectiveLivreur || null,
  });
  return { date, livreurId: effectiveLivreur || null, ...report, orders: delivered, confirmation };
}

router.get('/cash/today', wrap(async (req, res) => {
  res.json(await cashForDay(req, req.query.date, req.query.livreurId));
}));

router.post('/cash/confirm', requireRole('vendeur'), wrap(async (req, res) => {
  const report = await cashForDay(req, req.body && req.body.date, req.body && req.body.livreurId);
  const confirmation = await CashConfirmation.findOneAndUpdate(
    { sellerId: req.user.id, date: report.date, livreurId: report.livreurId },
    {
      collected: report.collected, commission: report.commission,
      toReturn: report.toReturn, confirmedAt: new Date(),
    },
    { new: true, upsert: true }
  );
  res.json({ confirmation, report });
}));

router.get('/settings', wrap(async (req, res) => {
  let settings = await Settings.findOne({ sellerId: sellerIdOf(req) });
  if (!settings && req.user.role === 'vendeur') {
    settings = await Settings.create({ sellerId: req.user.id });
  }
  res.json({ settings: settings || { shopName: '', shopPhone: '', carriers: [], cityFees: [] } });
}));

router.put('/settings', requireRole('vendeur'), wrap(async (req, res) => {
  const b = req.body || {};
  const update = {};
  if (b.shopName !== undefined) update.shopName = v.str(b.shopName, { field: 'Nom boutique', max: 120 });
  if (b.shopPhone !== undefined) update.shopPhone = v.str(b.shopPhone, { field: 'Téléphone boutique', max: 20 });
  for (const f of ['commissionPerDelivery', 'adCostPerOrder', 'returnFee']) {
    if (b[f] !== undefined) update[f] = v.num(b[f], { field: f, required: true, max: 100000 });
  }
  if (b.codFeePercent !== undefined) {
    update.codFeePercent = v.num(b.codFeePercent, { field: 'Commission COD %', required: true, max: 100 });
  }
  if (b.lowStockThreshold !== undefined) {
    update.lowStockThreshold = v.int(b.lowStockThreshold, { field: 'Seuil stock faible', required: true, max: 100000 });
  }
  if (b.cityFees !== undefined) {
    if (!Array.isArray(b.cityFees) || b.cityFees.length > 200) {
      throw new DomainError(400, 'Frais par ville: liste de 200 max.');
    }
    update.cityFees = b.cityFees.map((c) => ({
      city: v.str(c && c.city, { field: 'Ville', required: true, max: 80 }),
      fee: v.num(c && c.fee, { field: 'Frais ville', required: true, max: 100000 }),
    }));
  }
  if (b.carriers !== undefined) {
    if (!Array.isArray(b.carriers) || b.carriers.length > 50) {
      throw new DomainError(400, 'Transporteurs: liste de 50 max.');
    }
    update.carriers = b.carriers.map((c) => v.str(c, { field: 'Transporteur', required: true, max: 60 }));
  }
  if (b.providers !== undefined) {
    if (!Array.isArray(b.providers) || b.providers.length > 50) {
      throw new DomainError(400, 'Prestataires: liste de 50 max.');
    }
    update.providers = b.providers.map((pr) => ({
      name: v.str(pr && pr.name, { field: 'Prestataire', required: true, max: 60 }),
      service: v.str(pr && pr.service, { field: 'Service', max: 60 }),
      defaultFee: pr && pr.defaultFee !== '' && pr.defaultFee != null
        ? v.num(pr.defaultFee, { field: 'Frais par défaut', required: true, max: 100000 }) : null,
    }));
  }
  const settings = await Settings.findOneAndUpdate(
    { sellerId: req.user.id }, { $set: update }, { new: true, upsert: true, runValidators: true }
  );
  // Keep the seller organization name in sync with the shop name.
  if (update.shopName) {
    await Organization.updateOne(
      { ownerId: req.user.id, type: 'seller' }, { $set: { name: update.shopName } }
    );
  }
  res.json({ settings });
}));

router.get('/stats/summary', wrap(async (req, res) => {
  const sellerId = sellerIdOf(req);
  const filter = { sellerId };
  if (req.user.role === 'livreur') filter.livreurId = req.user.id;
  const orders = await Order.find(filter).limit(5000);
  const settings = await Settings.findOne({ sellerId });
  const profit = profitReport(orders, settings ? settings.toObject() : {});

  const byStatus = {};
  const bySource = {};
  const productSales = {};
  for (const o of orders) {
    byStatus[o.status] = (byStatus[o.status] || 0) + 1;
    bySource[o.source] = (bySource[o.source] || 0) + 1;
    if (o.status === 'livree') {
      for (const i of o.items) productSales[i.name] = (productSales[i.name] || 0) + i.qty;
    }
  }
  const bestProducts = Object.entries(productSales)
    .map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty).slice(0, 5);

  // Cash collected per day, last 7 Casablanca days (backlog T24).
  const cashByDay = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 3600 * 1000);
    const dateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d);
    const { start, end } = dayRange(dateStr);
    const dayOrders = orders.filter((o) =>
      o.status === 'livree' && o.deliveredAt && o.deliveredAt >= start && o.deliveredAt < end);
    cashByDay.push({
      date: dateStr,
      delivered: dayOrders.length,
      collected: dayOrders.reduce((s, o) => s + (Number(o.cashReceived) || 0), 0),
    });
  }

  const now = Date.now();
  const alerts = {
    toConfirmOver24h: orders.filter((o) =>
      ['nouvelle', 'injoignable'].includes(o.status) && now - o.createdAt > 24 * 3600 * 1000).length,
    stuckInDeliveryOver48h: orders.filter((o) =>
      o.status === 'en_livraison' && now - o.updatedAt > 48 * 3600 * 1000).length,
    returnsToReceive: orders.filter((o) => o.status === 'refusee').length,
  };
  const threshold = settings ? settings.lowStockThreshold : 5;
  const products = await Product.find({ sellerId });
  const lowStock = products
    .filter((p) => p.stock - p.reserved <= threshold)
    .map((p) => ({ name: p.name, barcode: p.barcode, available: Math.max(0, p.stock - p.reserved) }));

  // A livreur sees his delivery performance, not the shop's margins (audit S9).
  const publicProfit = req.user.role === 'vendeur' ? profit : {
    ordersCount: profit.ordersCount,
    deliveredCount: profit.deliveredCount,
    refusedCount: profit.refusedCount,
    collected: profit.collected,
    commission: profit.commission,
    deliveryRate: profit.deliveryRate,
    refusalRate: profit.refusalRate,
  };
  // Dashboard metrics from real data (counts via DB, money via ledger).
  const countFilter = { sellerId };
  if (req.user.role === 'livreur') countFilter.livreurId = req.user.id;
  const statusCounts = await Order.aggregate([
    { $match: { sellerId: new (require('mongoose').Types.ObjectId)(sellerId),
      ...(req.user.role === 'livreur'
        ? { livreurId: new (require('mongoose').Types.ObjectId)(req.user.id) } : {}) } },
    { $group: { _id: '$status', n: { $sum: 1 } } },
  ]);
  const counts = {};
  for (const row of statusCounts) counts[row._id] = row.n;
  const totalOrders = Object.values(counts).reduce((a, n) => a + n, 0);
  const deliveredN = counts.livree || 0;
  const refusedN = (counts.refusee || 0) + (counts.retour_recue || 0);
  const finance = req.user.role === 'vendeur'
    ? await ledger.balancesFor(sellerId)
    : await ledger.balancesFor(sellerId, req.user.id);
  const stockOverview = {
    products: products.length,
    unitsInStock: products.reduce((a, pr) => a + pr.stock, 0),
    unitsReserved: products.reduce((a, pr) => a + pr.reserved, 0),
    unitsAvailable: products.reduce((a, pr) => a + Math.max(0, pr.stock - pr.reserved), 0),
    lowStockCount: lowStock.length,
  };
  const dashboard = {
    totalOrders,
    pendingOrders: (counts.nouvelle || 0) + (counts.injoignable || 0)
      + (counts.confirmee || 0) + (counts.preparee || 0) + (counts.en_livraison || 0),
    deliveredOrders: deliveredN,
    refusedOrders: counts.refusee || 0,
    returnedOrders: counts.retour_recue || 0,
    deliverySuccessRate: (deliveredN + refusedN)
      ? Math.round((deliveredN / (deliveredN + refusedN)) * 1000) / 10 : 0,
    cashCollected: finance.collected,
    deliveryFees: finance.deliveryFees,
    commissions: finance.commissions,
    sellerDue: finance.sellerDue,
    discrepancies: finance.discrepancies,
    outstandingCash: finance.outstanding,
    stock: stockOverview,
  };
  // Livreur daily summary (today, Casablanca) + assigned count.
  let livreurSummary = null;
  if (req.user.role === 'livreur') {
    const today = await cashForDay(req);
    livreurSummary = {
      assigned: (counts.en_livraison || 0) + (counts.preparee || 0),
      deliveredToday: today.deliveredCount,
      collectedToday: today.collected,
      commissionToday: today.commission,
      toReturnToday: today.toReturn,
      outstandingCash: finance.outstanding,
    };
  }
  res.json({
    profit: publicProfit, byStatus, bySource, bestProducts, alerts, lowStock,
    cashByDay, dashboard, finance, livreurSummary,
  });
}));

module.exports = router;
module.exports.dayRange = dayRange;
