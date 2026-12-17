'use strict';
const mongoose = require('mongoose');
const { STATUSES, REFUSAL_REASONS, SOURCES } = require('../utils/domain');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, default: '', maxlength: 20 },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['vendeur', 'livreur'], required: true },
    // For a livreur: the vendeur he works for. For a vendeur: null (he is the seller).
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    commissionPerDelivery: { type: Number, default: 20, min: 0, max: 100000 },
  },
  { timestamps: true }
);

const productSchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    variant: { type: String, default: '', maxlength: 80 },
    price: { type: Number, required: true, min: 0 },
    costPrice: { type: Number, default: 0, min: 0 },
    stock: { type: Number, default: 0, min: 0, validate: { validator: Number.isInteger, message: 'stock entier' } },
    reserved: { type: Number, default: 0, min: 0, validate: { validator: Number.isInteger, message: 'reserved entier' } }, // reserved at confirmation
    barcode: { type: String, required: true }, // PRD-000001, ID only; unique per seller (below)
    ean: { type: String, default: '', maxlength: 32 },
    photoUrl: { type: String, default: '', maxlength: 500 },
  },
  { timestamps: true }
);
// Sequences are per seller, so codes are unique per seller — a global unique
// index would make the second seller's first product collide (audit C1).
productSchema.index({ sellerId: 1, barcode: 1 }, { unique: true });

const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: String,
    variant: { type: String, default: '' },
    qty: { type: Number, required: true, min: 1, max: 999, validate: { validator: Number.isInteger, message: 'qty entier' } },
    unitPrice: { type: Number, required: true, min: 0 },
    unitCost: { type: Number, default: 0, min: 0 },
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
    number: { type: String, required: true }, // WSL-2026-000001, ID only in barcode; unique per seller
    client: {
      name: { type: String, required: true, maxlength: 120 },
      phone: { type: String, required: true, index: true, maxlength: 20 },
      phone2: { type: String, default: '', maxlength: 20 },
      city: { type: String, required: true, maxlength: 80 },
      address: { type: String, default: '', maxlength: 300 },
      landmark: { type: String, default: '', maxlength: 200 }, // repère: "près du marché"
    },
    source: { type: String, enum: SOURCES, default: 'whatsapp' },
    items: [orderItemSchema],
    deliveryFee: { type: Number, default: 0, min: 0 },
    total: { type: Number, required: true, min: 0 },
    status: { type: String, enum: STATUSES, default: 'nouvelle', index: true },
    refusalReason: { type: String, enum: [...REFUSAL_REASONS, null], default: null },
    cashReceived: { type: Number, default: null, min: 0 },
    commission: { type: Number, default: null, min: 0 },
    carrier: { type: String, default: '', maxlength: 60 }, // own livreur or Sendit/Amana/Speedaf/...
    awb: { type: String, default: '', maxlength: 80 },
    importKey: { type: String, default: null }, // CSV row fingerprint, dedupe (audit C3) // carrier tracking number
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
    refusedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
orderSchema.index({ sellerId: 1, number: 1 }, { unique: true });
orderSchema.index(
  { sellerId: 1, importKey: 1 },
  { unique: true, partialFilterExpression: { importKey: { $type: 'string' } } }
);
orderSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, 'client.phone': 1 });

const settingsSchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    shopName: { type: String, default: '', maxlength: 120 },
    shopPhone: { type: String, default: '', maxlength: 20 },
    commissionPerDelivery: { type: Number, default: 20, min: 0, max: 100000 },
    adCostPerOrder: { type: Number, default: 0, min: 0, max: 100000 },
    returnFee: { type: Number, default: 25, min: 0, max: 100000 },
    codFeePercent: { type: Number, default: 0, min: 0, max: 100 },
    lowStockThreshold: { type: Number, default: 5, min: 0, max: 100000 },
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
  try {
    const doc = await Counter.findOneAndUpdate(
      { key: `${sellerId}:${kind}` },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );
    return doc.seq;
  } catch (err) {
    // Concurrent first upserts can race on the unique key; retry once —
    // the document exists by then and the $inc is atomic.
    if (err && err.code === 11000) {
      const doc = await Counter.findOneAndUpdate(
        { key: `${sellerId}:${kind}` }, { $inc: { seq: 1 } }, { new: true }
      );
      return doc.seq;
    }
    throw err;
  }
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
