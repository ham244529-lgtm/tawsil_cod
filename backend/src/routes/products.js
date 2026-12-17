'use strict';
const express = require('express');
const { Product, Order, Settings, nextSeq } = require('../models');
const { requireAuth, requireRole, sellerIdOf } = require('../middleware/auth');
const { wrap } = require('../utils/http');
const { DomainError } = require('../utils/domain');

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

router.get('/', wrap(async (req, res) => {
  const products = await Product.find({ sellerId: sellerIdOf(req) }).sort({ createdAt: -1 });
  res.json({ products: await decorate(products, sellerIdOf(req)) });
}));

router.post('/', requireRole('vendeur'), wrap(async (req, res) => {
  const { name, variant, price, costPrice, stock, ean, photoUrl } = req.body || {};
  if (!name || price == null) throw new DomainError(400, 'Nom et prix requis.');
  const seq = await nextSeq(req.user.id, 'product');
  const product = await Product.create({
    sellerId: req.user.id, name, variant: variant || '',
    price: Number(price), costPrice: Number(costPrice) || 0,
    stock: Number(stock) || 0, ean: ean || '', photoUrl: photoUrl || '',
    barcode: `PRD-${String(seq).padStart(6, '0')}`, // barcode = ID only
  });
  res.status(201).json({ product: (await decorate([product], req.user.id))[0] });
}));

router.patch('/:id', requireRole('vendeur'), wrap(async (req, res) => {
  const product = await Product.findOne({ _id: req.params.id, sellerId: req.user.id });
  if (!product) throw new DomainError(404, 'Produit introuvable.');
  for (const f of ['name', 'variant', 'ean', 'photoUrl']) if (req.body[f] != null) product[f] = req.body[f];
  for (const f of ['price', 'costPrice', 'stock']) if (req.body[f] != null) product[f] = Number(req.body[f]);
  await product.save();
  res.json({ product: (await decorate([product], req.user.id))[0] });
}));

/** Stock movement after scanning a PRD ticket: { delta: +10 } or { delta: -1 }. */
router.post('/:id/stock', requireRole('vendeur'), wrap(async (req, res) => {
  const delta = Number(req.body && req.body.delta);
  if (!delta) throw new DomainError(400, 'delta requis (ex: 10 ou -1).');
  const product = await Product.findOne({ _id: req.params.id, sellerId: req.user.id });
  if (!product) throw new DomainError(404, 'Produit introuvable.');
  product.stock = Math.max(0, product.stock + delta);
  await product.save();
  res.json({ product: (await decorate([product], req.user.id))[0] });
}));

router.delete('/:id', requireRole('vendeur'), wrap(async (req, res) => {
  const used = await Order.exists({ sellerId: req.user.id, 'items.productId': req.params.id });
  if (used) throw new DomainError(409, 'Produit présent dans des commandes: suppression impossible.');
  const deleted = await Product.findOneAndDelete({ _id: req.params.id, sellerId: req.user.id });
  if (!deleted) throw new DomainError(404, 'Produit introuvable.');
  res.json({ ok: true });
}));

module.exports = router;
