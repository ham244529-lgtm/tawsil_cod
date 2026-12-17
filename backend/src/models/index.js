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
    // External delivery provider, RECORD-ONLY in Phase 1 (no carrier API is
    // connected; the seller records what the company reports). carrier/awb
    // above stay as legacy mirrors of providerName/trackingRef.
    providerName: { type: String, default: '', maxlength: 60 },
    providerService: { type: String, default: '', maxlength: 60 },
    shipmentRef: { type: String, default: '', maxlength: 80 },
    trackingRef: { type: String, default: '', maxlength: 80 },
    providerFee: { type: Number, default: null, min: 0 },
    providerReportedCash: { type: Number, default: null, min: 0 },
    providerStatus: { type: String, default: '', maxlength: 60 },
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
    // External providers the seller works with (record-only; no API in Phase 1).
    providers: [{
      name: { type: String, maxlength: 60 },
      service: { type: String, default: '', maxlength: 60 },
      defaultFee: { type: Number, default: null, min: 0 },
    }],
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


/**
 * Organizations + memberships (Phase 1, minimal & migration-safe).
 * Today every seller gets one seller organization; enforcement still uses
 * sellerId everywhere, so isolation/tests are unchanged. Company
 * organizations and seller<->company relationships build on this in Phase 2
 * (see docs/phase1/architecture-notes.md).
 */
const organizationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['seller', 'company'], required: true, default: 'seller' },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
  },
  { timestamps: true }
);
organizationSchema.index({ ownerId: 1, type: 1 }, { unique: true });

const membershipSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    role: { type: String, enum: ['owner', 'member', 'livreur'], required: true },
  },
  { timestamps: true }
);
membershipSchema.index({ userId: 1, orgId: 1 }, { unique: true });
membershipSchema.index({ orgId: 1 });

const LEDGER_TYPES = [
  'cod_expected', 'cash_collected', 'delivery_fee', 'commission', 'seller_due',
  'cash_handover', 'settlement_recorded', 'correction', 'discrepancy',
];

/**
 * Financial ledger entry: one immutable money fact, in MAD.
 * Wassel records and reconciles money; it never holds or transfers funds.
 * Corrections are NEW compensating entries (type 'correction', signed
 * amount, reversesEntryId) — history is never edited or deleted.
 * idempotencyKey is unique: posting the same event twice (double scan,
 * concurrent retry, offline sync later) can never double-post.
 */
const ledgerEntrySchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null },
    type: { type: String, enum: LEDGER_TYPES, required: true },
    amount: { type: Number, required: true }, // MAD; signed for correction/discrepancy
    currency: { type: String, default: 'MAD', maxlength: 3 },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null, index: true },
    orderNumber: { type: String, default: '', maxlength: 32 },
    livreurId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    providerName: { type: String, default: '', maxlength: 60 },
    idempotencyKey: { type: String, required: true, unique: true, maxlength: 200 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, default: '', maxlength: 300 },
    reversesEntryId: { type: mongoose.Schema.Types.ObjectId, ref: 'LedgerEntry', default: null },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);
ledgerEntrySchema.index({ sellerId: 1, createdAt: -1 });
ledgerEntrySchema.index({ sellerId: 1, type: 1, createdAt: -1 });
ledgerEntrySchema.index({ sellerId: 1, livreurId: 1, type: 1 });

// Immutability guard: no update/delete path exists in the API, and the model
// itself refuses mutation if future code tries.
const immutable = function (next) {
  next(new Error('LedgerEntry is immutable: post a correction entry instead.'));
};
ledgerEntrySchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete'],
  immutable
);
ledgerEntrySchema.pre('save', function (next) {
  if (!this.isNew) return immutable(next);
  return next();
});

/**
 * Cash handover (two-sided): the livreur reports an amount, the vendeur
 * confirms what he actually received. A mismatch creates a discrepancy
 * ledger entry. This records a physical cash handover; Wassel moves no money.
 */
const handoverSchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null },
    livreurId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amountReported: { type: Number, required: true, min: 0 },
    amountConfirmed: { type: Number, default: null, min: 0 },
    status: { type: String, enum: ['reported', 'confirmed', 'discrepancy'], default: 'reported' },
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    confirmedAt: { type: Date, default: null },
    note: { type: String, default: '', maxlength: 300 },
    idempotencyKey: { type: String, default: null, maxlength: 200 },
  },
  { timestamps: true }
);
handoverSchema.index(
  { sellerId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

/** Stock movement audit: every reserve/deduct/restore/adjust, idempotent. */
const stockMovementSchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    type: {
      type: String,
      enum: ['create', 'reserve', 'release', 'deduct', 'restore', 'adjust'],
      required: true,
    },
    qty: { type: Number, required: true }, // absolute units concerned
    stockDelta: { type: Number, default: 0 },
    reservedDelta: { type: Number, default: 0 },
    stockAfter: { type: Number, default: null },
    reservedAfter: { type: Number, default: null },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
    orderNumber: { type: String, default: '', maxlength: 32 },
    idempotencyKey: { type: String, required: true, unique: true, maxlength: 200 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, default: '', maxlength: 200 },
  },
  { timestamps: true }
);
stockMovementSchema.index({ sellerId: 1, productId: 1, createdAt: -1 });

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
  LEDGER_TYPES,
  User: mongoose.model('User', userSchema),
  Organization: mongoose.model('Organization', organizationSchema),
  Membership: mongoose.model('Membership', membershipSchema),
  LedgerEntry: mongoose.model('LedgerEntry', ledgerEntrySchema),
  Handover: mongoose.model('Handover', handoverSchema),
  StockMovement: mongoose.model('StockMovement', stockMovementSchema),
  Product: mongoose.model('Product', productSchema),
  Order: mongoose.model('Order', orderSchema),
  Settings: mongoose.model('Settings', settingsSchema),
  CashConfirmation: mongoose.model('CashConfirmation', cashConfirmationSchema),
  Counter: mongoose.model('Counter', counterSchema),
  nextSeq,
};
