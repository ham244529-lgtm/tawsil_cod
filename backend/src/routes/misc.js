'use strict';
const express = require('express');
const { Order, Product, Settings, CashConfirmation } = require('../models');
const { requireAuth, requireRole, sellerIdOf } = require('../middleware/auth');
const { wrap } = require('../utils/http');
const { DomainError, cashReport, profitReport } = require('../utils/domain');
const { findVisibleOrder } = require('./orders');

const router = express.Router();
router.use(requireAuth);

/** Scan / manual code lookup: PRD-… = product, WSL-… = order. Barcode = ID only. */
router.get('/scan/:code', wrap(async (req, res) => {
  const code = String(req.params.code).trim().toUpperCase();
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
  if (byEan) return res.json({ type: 'product', product: byEan });
  throw new DomainError(404, `Code inconnu: ${code}`);
}));

function dayRange(dateStr) {
  const date = dateStr || new Date().toISOString().slice(0, 10);
  const start = new Date(`${date}T00:00:00.000Z`);
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  return { date, start, end };
}

async function cashForDay(req, dateStr, livreurId) {
  const { date, start, end } = dayRange(dateStr);
  const filter = { sellerId: sellerIdOf(req), status: 'livree', deliveredAt: { $gte: start, $lt: end } };
  const effectiveLivreur = req.user.role === 'livreur' ? req.user.id : livreurId;
  if (effectiveLivreur) filter.livreurId = effectiveLivreur;
  const delivered = await Order.find(filter);
  const refusedToday = await Order.find({
    sellerId: sellerIdOf(req), status: 'refusee',
    ...(effectiveLivreur ? { livreurId: effectiveLivreur } : {}),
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
  if (!settings) settings = await Settings.create({ sellerId: sellerIdOf(req) });
  res.json({ settings });
}));

router.put('/settings', requireRole('vendeur'), wrap(async (req, res) => {
  const allowed = ['shopName', 'shopPhone', 'commissionPerDelivery', 'adCostPerOrder',
    'returnFee', 'codFeePercent', 'lowStockThreshold', 'cityFees', 'carriers'];
  const update = {};
  for (const f of allowed) if (req.body && req.body[f] !== undefined) update[f] = req.body[f];
  const settings = await Settings.findOneAndUpdate(
    { sellerId: req.user.id }, update, { new: true, upsert: true }
  );
  res.json({ settings });
}));

router.get('/stats/summary', wrap(async (req, res) => {
  const sellerId = sellerIdOf(req);
  const filter = { sellerId };
  if (req.user.role === 'livreur') filter.livreurId = req.user.id;
  const orders = await Order.find(filter);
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

  res.json({ profit, byStatus, bySource, bestProducts, alerts, lowStock });
}));

module.exports = router;
