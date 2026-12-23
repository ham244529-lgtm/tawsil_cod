'use strict';
/**
 * Financial ledger posting service.
 *
 * Rules (Phase 1 brief):
 * - Wassel records and reconciles money; it never holds or transfers funds.
 * - Entries are immutable. Corrections are new compensating entries.
 * - Posting is idempotent: every entry carries a unique idempotencyKey.
 *   Posting the same event twice (double scan, concurrent retry, future
 *   offline sync) returns the existing entry — cash can never double-post.
 * - Balances are derived from entries, never stored as editable totals.
 */
const { LedgerEntry, StockMovement } = require('../models');
const { round2, ledgerBalances } = require('../utils/domain');
const { ensureSellerOrg } = require('./org');

async function orgIdForSeller(sellerId) {
  try {
    const { User } = require('../models');
    const seller = await User.findById(sellerId).select('name role');
    if (!seller) return null;
    const org = await ensureSellerOrg(seller);
    return org ? org._id : null;
  } catch {
    return null; // org tagging must never block a money record
  }
}

/** Post one entry; on idempotency-key conflict return the existing entry. */
async function postEntry(entry) {
  const doc = { currency: 'MAD', meta: {}, ...entry, amount: round2(entry.amount) };
  if (!doc.orgId && doc.sellerId) doc.orgId = await orgIdForSeller(doc.sellerId);
  try {
    return { entry: await LedgerEntry.create(doc), created: true };
  } catch (err) {
    if (err && err.code === 11000) {
      const existing = await LedgerEntry.findOne({ idempotencyKey: doc.idempotencyKey });
      if (existing) return { entry: existing, created: false };
    }
    throw err;
  }
}

function orderBase(order, actorId) {
  return {
    sellerId: order.sellerId,
    orderId: order._id,
    orderNumber: order.number,
    livreurId: order.livreurId || null,
    providerName: order.providerName || order.carrier || '',
    createdBy: actorId || null,
  };
}

/** Parcel goes out: record the COD amount expected. Idempotent per order. */
async function postExpected(order, actorId) {
  return postEntry({
    ...orderBase(order, actorId),
    type: 'cod_expected',
    amount: order.total,
    idempotencyKey: `order:${order._id}:cod_expected`,
    note: `Montant COD attendu pour ${order.number}`,
  });
}

/**
 * Delivery with cash: post expected (if missing), collected, delivery fee,
 * commission and seller-due entries. Every key is per order+event, so a
 * duplicate/concurrent delivery can never double-post. Example: orders of
 * 269 + 249 MAD, commission 20 each -> collected 518, commission 40,
 * seller due 478, all derived from these entries.
 */
async function postDelivery(order, actorId) {
  const base = orderBase(order, actorId);
  const cash = Number(order.cashReceived) || 0;
  const commission = Number(order.commission) || 0;
  const fee = order.providerFee != null ? Number(order.providerFee) : Number(order.deliveryFee) || 0;
  const results = [];
  results.push(await postExpected(order, actorId));
  results.push(await postEntry({
    ...base, type: 'cash_collected', amount: cash,
    idempotencyKey: `order:${order._id}:cash_collected`,
    note: `Cash collecté à la livraison de ${order.number}`,
  }));
  results.push(await postEntry({
    ...base, type: 'delivery_fee', amount: fee,
    idempotencyKey: `order:${order._id}:delivery_fee`,
    note: order.providerName
      ? `Frais du prestataire ${order.providerName} pour ${order.number} (enregistrés, non transférés)`
      : `Frais de livraison inclus dans le total de ${order.number}`,
    meta: { includedInTotal: order.providerFee == null },
  }));
  results.push(await postEntry({
    ...base, type: 'commission', amount: commission,
    idempotencyKey: `order:${order._id}:commission`,
    note: `Commission de livraison pour ${order.number}`,
  }));
  results.push(await postEntry({
    ...base, type: 'seller_due', amount: round2(cash - commission),
    idempotencyKey: `order:${order._id}:seller_due`,
    note: `Dû au vendeur pour ${order.number}: ${cash} - ${commission} = ${round2(cash - commission)} MAD`,
  }));
  return results;
}

/** Refusal: reverse the expectation with a compensating correction entry. */
async function postRefusal(order, actorId) {
  const expected = await LedgerEntry.findOne({
    idempotencyKey: `order:${order._id}:cod_expected`,
  }).select('_id');
  if (!expected) return null; // never went out with an expectation recorded
  return postEntry({
    ...orderBase(order, actorId),
    type: 'correction',
    amount: -Number(order.total) || 0,
    idempotencyKey: `order:${order._id}:expected_reversed`,
    reversesEntryId: expected._id,
    note: `Commande ${order.number} refusée: attente COD annulée (aucun cash collecté)`,
    meta: { appliesTo: 'cod_expected' },
  });
}

/**
 * External provider reports cash for an order: record the report and, when
 * it differs from what the seller is due, a signed discrepancy entry.
 * Record-only: no carrier API is connected in Phase 1.
 */
async function postProviderReport(order, reportedCash, actorId) {
  const due = await LedgerEntry.findOne({
    idempotencyKey: `order:${order._id}:seller_due`,
  }).select('amount');
  const expectedDue = due ? due.amount : round2((Number(order.cashReceived) || order.total) - (Number(order.commission) || 0));
  const diff = round2(reportedCash - expectedDue);
  const keyBase = `order:${order._id}:provider_report:${reportedCash}`;
  const report = await postEntry({
    ...orderBase(order, actorId),
    type: 'settlement_recorded',
    amount: reportedCash,
    idempotencyKey: keyBase,
    note: `Cash rapporté par ${order.providerName || 'le prestataire'} pour ${order.number} (enregistrement seulement)`,
    meta: { kind: 'provider_report', expectedDue },
  });
  let discrepancy = null;
  if (diff !== 0) {
    discrepancy = await postEntry({
      ...orderBase(order, actorId),
      type: 'discrepancy',
      amount: diff,
      idempotencyKey: `${keyBase}:discrepancy`,
      note: `Écart prestataire pour ${order.number}: rapporté ${reportedCash} MAD, dû attendu ${expectedDue} MAD`,
      meta: { expectedDue, reportedCash },
    });
  }
  return { report, discrepancy, expectedDue, diff };
}

/** Balances for a seller (optionally one livreur), derived from entries. */
async function balancesFor(sellerId, livreurId) {
  const filter = { sellerId };
  if (livreurId) filter.livreurId = livreurId;
  const entries = await LedgerEntry.find(filter).select('type amount meta livreurId').lean();
  return ledgerBalances(entries);
}

/** Outstanding cash per livreur (seller_due + corrections - confirmed). */
async function outstandingByLivreur(sellerId) {
  const entries = await LedgerEntry.find({ sellerId, livreurId: { $ne: null } })
    .select('type amount meta livreurId').lean();
  const byLivreur = new Map();
  for (const e of entries) {
    const key = String(e.livreurId);
    if (!byLivreur.has(key)) byLivreur.set(key, []);
    byLivreur.get(key).push(e);
  }
  return [...byLivreur.entries()].map(([livreurId, list]) => ({
    livreurId,
    ...ledgerBalances(list),
  }));
}

/** Record one stock movement; idempotent on its key. */
async function postStockMovement(movement) {
  const doc = { ...movement };
  if (!doc.orgId && doc.sellerId) doc.orgId = await orgIdForSeller(doc.sellerId);
  try {
    return { movement: await StockMovement.create(doc), created: true };
  } catch (err) {
    if (err && err.code === 11000) {
      const existing = await StockMovement.findOne({ idempotencyKey: doc.idempotencyKey });
      if (existing) return { movement: existing, created: false };
    }
    throw err;
  }
}

module.exports = {
  postEntry, postExpected, postDelivery, postRefusal, postProviderReport,
  balancesFor, outstandingByLivreur, postStockMovement, orgIdForSeller,
};

/**
 * Phase 2: delivery through a partner company. Posts expected, collected,
 * company fee and seller-due (collected - fee) with counterparty orgs.
 * Keys are per shipment+event: duplicate/concurrent delivery posts once.
 * Example: 269 + 249 collected, fees 20+20 -> seller due 478 from ledger.
 */
async function postShipmentExpected(shipment, actorId) {
  return postEntry({
    sellerId: shipment.sellerId, orgId: shipment.sellerOrgId,
    counterpartyOrgId: shipment.companyOrgId, companyOrgId: shipment.companyOrgId,
    shipmentId: shipment._id, partnershipId: shipment.partnershipId,
    orderId: shipment.orderId, orderNumber: shipment.code,
    livreurId: shipment.assignedCourierId || null,
    type: 'cod_expected', amount: shipment.codAmount,
    idempotencyKey: `shipment:${shipment._id}:cod_expected`,
    createdBy: actorId || null,
    note: `Montant COD attendu via société pour ${shipment.code}`,
  });
}

async function postShipmentDelivery(shipment, actorId) {
  const cash = Number(shipment.cashCollected) || 0;
  const fee = Number(shipment.feeSnapshot && shipment.feeSnapshot.totalFee) || 0;
  const base = {
    sellerId: shipment.sellerId, orgId: shipment.sellerOrgId,
    counterpartyOrgId: shipment.companyOrgId, companyOrgId: shipment.companyOrgId,
    shipmentId: shipment._id, partnershipId: shipment.partnershipId,
    orderId: shipment.orderId, orderNumber: shipment.code,
    livreurId: shipment.assignedCourierId || null, createdBy: actorId || null,
  };
  const results = [];
  results.push(await postShipmentExpected(shipment, actorId));
  results.push(await postEntry({
    ...base, type: 'cash_collected', amount: cash,
    idempotencyKey: `shipment:${shipment._id}:cash_collected`,
    note: `Cash collecté par le livreur société pour ${shipment.code}`,
  }));
  results.push(await postEntry({
    ...base, type: 'company_fee', amount: fee,
    idempotencyKey: `shipment:${shipment._id}:company_fee`,
    note: `Frais société pour ${shipment.code} (enregistrés, non transférés)`,
    meta: { deliveryFee: shipment.feeSnapshot.deliveryFee, codFee: shipment.feeSnapshot.codFee },
  }));
  results.push(await postEntry({
    ...base, type: 'seller_due', amount: round2(cash - fee),
    idempotencyKey: `shipment:${shipment._id}:seller_due`,
    note: `Dû au vendeur pour ${shipment.code}: ${cash} - ${fee} = ${round2(cash - fee)} MAD`,
  }));
  return results;
}

async function postShipmentRefusal(shipment, actorId) {
  const expected = await LedgerEntry.findOne({
    idempotencyKey: `shipment:${shipment._id}:cod_expected`,
  }).select('_id');
  if (!expected) return null;
  return postEntry({
    sellerId: shipment.sellerId, orgId: shipment.sellerOrgId,
    counterpartyOrgId: shipment.companyOrgId, companyOrgId: shipment.companyOrgId,
    shipmentId: shipment._id, partnershipId: shipment.partnershipId,
    orderId: shipment.orderId, orderNumber: shipment.code,
    livreurId: shipment.assignedCourierId || null,
    type: 'correction', amount: -Number(shipment.codAmount) || 0,
    idempotencyKey: `shipment:${shipment._id}:expected_reversed`,
    reversesEntryId: expected._id, createdBy: actorId || null,
    note: `Expédition ${shipment.code} refusée: attente COD annulée`,
    meta: { appliesTo: 'cod_expected' },
  });
}

/**
 * Company finance balances derived from ledger entries of one company org:
 * totals, per partner seller (due/settled/outstanding), per courier
 * (collected - confirmed handovers = outstanding cash in courier hands).
 */
async function companyBalances(companyOrgId) {
  const entries = await LedgerEntry.find({ companyOrgId })
    .select('type amount meta sellerId livreurId partnershipId').lean();
  const totals = ledgerBalances(entries);
  const bySeller = new Map();
  const byCourier = new Map();
  for (const e of entries) {
    if (e.sellerId) {
      const k = String(e.sellerId);
      if (!bySeller.has(k)) bySeller.set(k, []);
      bySeller.get(k).push(e);
    }
    if (e.livreurId && ['cash_collected', 'courier_handover', 'cash_handover'].includes(e.type)) {
      const k = String(e.livreurId);
      if (!byCourier.has(k)) byCourier.set(k, { courierId: k, collected: 0, handedOver: 0, reported: 0 });
      const c = byCourier.get(k);
      if (e.type === 'cash_collected') c.collected = round2(c.collected + e.amount);
      if (e.type === 'courier_handover') c.handedOver = round2(c.handedOver + e.amount);
      if (e.type === 'cash_handover') c.reported = round2(c.reported + e.amount);
    }
  }
  return {
    totals,
    bySeller: [...bySeller.entries()].map(([sellerId, list]) => ({ sellerId, ...ledgerBalances(list) })),
    byCourier: [...byCourier.values()].map((c) => ({
      ...c, outstanding: round2(c.collected - c.handedOver),
    })),
  };
}

module.exports.postShipmentExpected = postShipmentExpected;
module.exports.postShipmentDelivery = postShipmentDelivery;
module.exports.postShipmentRefusal = postShipmentRefusal;
module.exports.companyBalances = companyBalances;
