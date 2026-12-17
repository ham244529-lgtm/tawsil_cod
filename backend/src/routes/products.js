'use strict';
const express = require('express');
const { Product, Order, Settings, StockMovement, nextSeq } = require('../models');
const crypto = require('crypto');
const ledger = require('../services/ledger');
const { requireAuth, requireRole, sellerIdOf } = require('../middleware/auth');
const { wrap } = require('../utils/http');
const { DomainError } = require('../utils/domain');
const v = require('../utils/validate');

const router = express.Router();
router.use(requireAuth);

async function decorate(products, sellerId) {
  const settings = await Settings.findOne({ sellerId });
  const threshold = settings ? settings.lowStockThreshold : 5;
  return products.map((p) => {
    const obj = p.toObject ? p.toObject() : p;
    obj.available = Math.max(0, obj.stock - obj.reserved);
    obj.lowStock = obj.available <= threshold;
    return obj;
  });
}

function productInput(b, { partial = false } = {}) {
  const out = {};
  const req = (field) => !partial && b[field] == null;
  if (b.name != null || req('name')) out.name = v.str(b.name, { field: 'Nom', required: true, max: 160 });
  if (b.variant != null) out.variant = v.str(b.variant, { field: 'Variante', max: 80 });
  if (b.ean != null) out.ean = v.str(b.ean, { field: 'EAN', max: 32 });
  if (b.photoUrl != null) {
    out.photoUrl = v.str(b.photoUrl, { field: 'Photo', max: 500 });
    if (out.photoUrl && !/^https?:\/\//i.test(out.photoUrl)) {
      throw new DomainError(400, 'Photo: URL http(s) uniquement.');
    }
  }
  if (b.price != null || req('price')) out.price = v.num(b.price, { field: 'Prix', required: true });
  if (b.costPrice != null) out.costPrice = v.num(b.costPrice, { field: 'Coût produit' });
  if (b.stock != null) out.stock = v.int(b.stock, { field: 'Stock', max: 1_000_000 });
  return out;
}

router.get('/', wrap(async (req, res) => {
  const products = await Product.find({ sellerId: sellerIdOf(req) }).sort({ createdAt: -1 }).limit(1000);
  res.json({ products: await decorate(products, sellerIdOf(req)) });
}));

router.post('/', requireRole('vendeur'), wrap(async (req, res) => {
  const input = productInput(req.body || {});
  const seq = await nextSeq(req.user.id, 'product');
  const product = await Product.create({
    sellerId: req.user.id,
    variant: '', costPrice: 0, stock: 0, ean: '', photoUrl: '',
    ...input,
    barcode: `PRD-${String(seq).padStart(6, '0')}`, // barcode = ID only
  });
  if (product.stock > 0) {
    await ledger.postStockMovement({
      sellerId: req.user.id, productId: product._id, type: 'create',
      qty: product.stock, stockDelta: product.stock, reservedDelta: 0,
      stockAfter: product.stock, reservedAfter: 0,
      idempotencyKey: `product:${product._id}:create`,
      createdBy: req.user.id, note: 'Stock initial à la création',
    });
  }
  res.status(201).json({ product: (await decorate([product], req.user.id))[0] });
}));

/** Inventory history for one product (vendeur; own products only). */
router.get('/:id/history', requireRole('vendeur'), wrap(async (req, res) => {
  const id = v.objectId(req.params.id, 'Produit');
  const product = await Product.findOne({ _id: id, sellerId: req.user.id }).select('_id name barcode stock reserved');
  if (!product) throw new DomainError(404, 'Produit introuvable.');
  const movements = await StockMovement.find({ sellerId: req.user.id, productId: id })
    .sort({ createdAt: -1 }).limit(200);
  res.json({ product, movements });
}));

router.patch('/:id', requireRole('vendeur'), wrap(async (req, res) => {
  const id = v.objectId(req.params.id, 'Produit');
  const input = productInput(req.body || {}, { partial: true });
  if (input.stock != null) {
    // Never let stock drop below what confirmed orders have reserved.
    const current = await Product.findOne({ _id: id, sellerId: req.user.id }).select('reserved stock');
    if (!current) throw new DomainError(404, 'Produit introuvable.');
    if (input.stock < current.reserved) {
      throw new DomainError(400, `Stock inférieur au réservé (${current.reserved}).`);
    }
  }
  const before = input.stock != null
    ? await Product.findOne({ _id: id, sellerId: req.user.id }).select('stock reserved') : null;
  const product = await Product.findOneAndUpdate(
    { _id: id, sellerId: req.user.id }, { $set: input }, { new: true, runValidators: true }
  );
  if (!product) throw new DomainError(404, 'Produit introuvable.');
  if (before && input.stock !== before.stock) {
    await ledger.postStockMovement({
      sellerId: req.user.id, productId: product._id, type: 'adjust',
      qty: Math.abs(input.stock - before.stock),
      stockDelta: input.stock - before.stock, reservedDelta: 0,
      stockAfter: product.stock, reservedAfter: product.reserved,
      idempotencyKey: `product:${product._id}:adjust:${crypto.randomUUID()}`,
      createdBy: req.user.id, note: 'Ajustement manuel du stock (modification produit)',
    });
  }
  res.json({ product: (await decorate([product], req.user.id))[0] });
}));

/** Stock movement after scanning a PRD ticket: { delta: +10 } or { delta: -1 }.
 *  Atomic conditional increment: stock can never go negative or below reserved. */
router.post('/:id/stock', requireRole('vendeur'), wrap(async (req, res) => {
  const id = v.objectId(req.params.id, 'Produit');
  const delta = v.int(req.body && req.body.delta, { field: 'delta', min: -1_000_000, max: 1_000_000, required: true });
  if (!delta) throw new DomainError(400, 'delta requis (ex: 10 ou -1).');
  const filter = { _id: id, sellerId: req.user.id };
  if (delta < 0) filter.$expr = { $gte: [{ $subtract: ['$stock', '$reserved'] }, -delta] };
  const product = await Product.findOneAndUpdate(
    filter, { $inc: { stock: delta } }, { new: true }
  );
  if (!product) {
    const exists = await Product.exists({ _id: id, sellerId: req.user.id });
    if (!exists) throw new DomainError(404, 'Produit introuvable.');
    throw new DomainError(400, 'Stock disponible insuffisant pour ce retrait.');
  }
  const clientKey = req.body && req.body.idempotencyKey
    ? v.str(req.body.idempotencyKey, { field: 'Clé d\'idempotence', max: 120 })
    : crypto.randomUUID();
  await ledger.postStockMovement({
    sellerId: req.user.id, productId: product._id, type: 'adjust',
    qty: Math.abs(delta), stockDelta: delta, reservedDelta: 0,
    stockAfter: product.stock, reservedAfter: product.reserved,
    idempotencyKey: `product:${product._id}:adjust:${clientKey}`,
    createdBy: req.user.id,
    note: v.str(req.body && req.body.note, { field: 'Note', max: 200 }) || 'Ajustement stock (scan PRD)',
  });
  res.json({ product: (await decorate([product], req.user.id))[0] });
}));

router.delete('/:id', requireRole('vendeur'), wrap(async (req, res) => {
  const id = v.objectId(req.params.id, 'Produit');
  const used = await Order.exists({ sellerId: req.user.id, 'items.productId': id });
  if (used) throw new DomainError(409, 'Produit présent dans des commandes: suppression impossible.');
  const deleted = await Product.findOneAndDelete({ _id: id, sellerId: req.user.id });
  if (!deleted) throw new DomainError(404, 'Produit introuvable.');
  res.json({ ok: true });
}));

module.exports = router;
