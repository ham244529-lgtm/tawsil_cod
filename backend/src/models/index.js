'use strict';
const mongoose = require('mongoose');
const { STATUSES, REFUSAL_REASONS, SOURCES } = require('../utils/domain');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, default: '' },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['vendeur', 'livreur'], required: true },
    // For a livreur: the vendeur he works for. For a vendeur: null (he is the seller).
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    commissionPerDelivery: { type: Number, default: 20 },
  },
  { timestamps: true }
);

const productSchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    variant: { type: String, default: '' },
    price: { type: Number, required: true, min: 0 },
    costPrice: { type: Number, default: 0, min: 0 },
    stock: { type: Number, default: 0, min: 0 },
    reserved: { type: Number, default: 0, min: 0 }, // reserved at confirmation
    barcode: { type: String, required: true, unique: true }, // PRD-000001, ID only
    ean: { type: String, default: '' },
    photoUrl: { type: String, default: '' },
  },
  { timestamps: true }
);

const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: String,
    variant: { type: String, default: '' },
    qty: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true },
    unitCost: { type: Number, default: 0 },
  },
  { _id: false }
);

const eventSchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    kind: { type: String, default: 'status' }, // status | call | delivery_attempt | note
    label: { type: String, required: true },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    livreurId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    number: { type: String, required: true, unique: true }, // WSL-2026-000001, ID only in barcode
    client: {
      name: { type: String, required: true },
      phone: { type: String, required: true, index: true },
      phone2: { type: String, default: '' },
      city: { type: String, required: true },
      address: { type: String, default: '' },
      landmark: { type: String, default: '' }, // repère: "près du marché"
    },
    source: { type: String, enum: SOURCES, default: 'whatsapp' },
    items: [orderItemSchema],
    deliveryFee: { type: Number, default: 0 },
    total: { type: Number, required: true },
    status: { type: String, enum: STATUSES, default: 'nouvelle', index: true },
    refusalReason: { type: String, enum: [...REFUSAL_REASONS, null], default: null },
    cashReceived: { type: Number, default: null },
    commission: { type: Number, default: null },
    carrier: { type: String, default: '' }, // own livreur or Sendit/Amana/Speedaf/...
    awb: { type: String, default: '' }, // carrier tracking number
    risk: {
      score: { type: Number, default: 0 },
      level: { type: String, enum: ['faible', 'moyen', 'eleve'], default: 'faible' },
      reasons: [String],
    },
    callAttempts: [{ at: { type: Date, default: Date.now }, by: mongoose.Schema.Types.ObjectId, note: String }],
    nextRelanceAt: { type: Date, default: null },
    deliveryAttempts: { type: Number, default: 0 },
    rescheduleDate: { type: Date, default: null },
    events: [eventSchema],
    deliveredAt: { type: Date, default: null },
  },
  { timestamps: true }
);
orderSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, 'client.phone': 1 });

const settingsSchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    shopName: { type: String, default: '' },
    shopPhone: { type: String, default: '' },
    commissionPerDelivery: { type: Number, default: 20 },
    adCostPerOrder: { type: Number, default: 0 },
    returnFee: { type: Number, default: 25 },
    codFeePercent: { type: Number, default: 0 },
    lowStockThreshold: { type: Number, default: 5 },
    cityFees: [{ city: String, fee: Number }],
    carriers: {
      type: [String],
      default: ['Livreur propre', 'Sendit', 'Amana', 'Speedaf', 'Cathedis', 'OzonExpress', 'Ameex', 'Autre'],
    },
  },
  { timestamps: true }
);

const cashConfirmationSchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    livreurId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    date: { type: String, required: true }, // YYYY-MM-DD
    collected: Number,
    commission: Number,
    toReturn: Number,
    confirmedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
cashConfirmationSchema.index({ sellerId: 1, date: 1, livreurId: 1 }, { unique: true });

const counterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  seq: { type: Number, default: 0 },
});

/** Atomic sequential code per seller, e.g. nextSeq(sellerId,'product') -> 1,2,3… */
async function nextSeq(sellerId, kind) {
  const Counter = mongoose.model('Counter');
  const doc = await Counter.findOneAndUpdate(
    { key: `${sellerId}:${kind}` },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return doc.seq;
}

module.exports = {
  User: mongoose.model('User', userSchema),
  Product: mongoose.model('Product', productSchema),
  Order: mongoose.model('Order', orderSchema),
  Settings: mongoose.model('Settings', settingsSchema),
  CashConfirmation: mongoose.model('CashConfirmation', cashConfirmationSchema),
  Counter: mongoose.model('Counter', counterSchema),
  nextSeq,
};
