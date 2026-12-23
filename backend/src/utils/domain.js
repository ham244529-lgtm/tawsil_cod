'use strict';
/**
 * Wassel COD — pure domain rules (no DB, no Express).
 * Everything money- or trust-critical lives here so it can be unit-tested:
 * status transitions + duplicate protection, cash formula, anti-fake-order
 * risk score, real profit, Moroccan phone validation, CSV helpers.
 */

const STATUSES = [
  'nouvelle', 'confirmee', 'preparee', 'en_livraison',
  'livree', 'refusee', 'retour_recue', 'annulee', 'injoignable',
];

const STATUS_LABELS = {
  nouvelle: 'Nouvelle',
  confirmee: 'Confirmée',
  preparee: 'Préparée',
  en_livraison: 'En livraison',
  livree: 'Livrée',
  refusee: 'Refusée',
  retour_recue: 'Retour reçue',
  annulee: 'Annulée',
  injoignable: 'Injoignable',
};

/** Allowed next statuses. No going backwards, ever. */
const TRANSITIONS = {
  nouvelle: ['confirmee', 'annulee', 'injoignable'],
  injoignable: ['confirmee', 'annulee'],
  confirmee: ['preparee', 'annulee'],
  preparee: ['en_livraison'],
  en_livraison: ['livree', 'refusee'],
  refusee: ['retour_recue'],
  livree: [],
  retour_recue: [],
  annulee: [],
};

const TERMINAL = ['livree', 'retour_recue', 'annulee'];
const REFUSAL_REASONS = ['prix', 'pas_interesse', 'fausse_commande', 'client_absent', 'autre'];
const SOURCES = ['whatsapp', 'instagram', 'facebook', 'tiktok', 'site_web', 'appel', 'autre'];

class DomainError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Guard a status change.
 * - Same status again  -> 409 (duplicate scan; cash must never double)
 * - Illegal transition -> 400
 */
function assertTransition(current, next) {
  if (!STATUSES.includes(next)) throw new DomainError(400, `Statut inconnu: ${next}`);
  if (current === next) {
    throw new DomainError(409, `Déjà « ${STATUS_LABELS[next]} » — scan en double bloqué.`);
  }
  const allowed = TRANSITIONS[current] || [];
  if (!allowed.includes(next)) {
    throw new DomainError(
      400,
      `Transition impossible: ${STATUS_LABELS[current] || current} → ${STATUS_LABELS[next]}.`
    );
  }
  return true;
}

/** Normalize a Moroccan phone to 0XXXXXXXXX. Accepts +212 / 00212 / spaces. */
function normalizePhone(raw) {
  if (!raw) return '';
  let p = String(raw).replace(/[\s.\-()]/g, '');
  if (p.startsWith('+212')) p = '0' + p.slice(4);
  else if (p.startsWith('00212')) p = '0' + p.slice(5);
  else if (p.startsWith('212') && p.length === 12) p = '0' + p.slice(3);
  return p;
}

/** Valid Moroccan mobile: 10 digits starting 06 or 07. */
function isValidMoroccanPhone(raw) {
  return /^0[67]\d{8}$/.test(normalizePhone(raw));
}

/**
 * Anti-fake-order risk score (private to the seller, never a public blacklist).
 * Returns { score 0..100, level: faible|moyen|eleve, reasons: [..] }.
 */
function riskScore({ phone, address, landmark, total, duplicateActive, pastRefusals = 0, pastDelivered = 0 }) {
  let score = 0;
  const reasons = [];
  if (!isValidMoroccanPhone(phone)) {
    score += 40;
    reasons.push('Numéro marocain invalide (doit commencer par 06 ou 07, 10 chiffres)');
  }
  if (duplicateActive) {
    score += 25;
    reasons.push('Ce numéro a déjà une commande active (doublon possible)');
  }
  const addr = String(address || '').trim();
  if (addr.length < 10 && !landmark) {
    score += 20;
    reasons.push('Adresse vague et aucun repère (landmark)');
  }
  if (Number(total) >= 500) {
    score += 10;
    reasons.push('Montant élevé (≥ 500 MAD)');
  }
  if (pastRefusals > 0) {
    score += Math.min(30, pastRefusals * 15);
    reasons.push(`Ce numéro a déjà refusé ${pastRefusals} colis chez vous`);
  }
  if (pastDelivered > 0) {
    score -= Math.min(20, pastDelivered * 10);
    reasons.push(`Client fidèle: ${pastDelivered} livraison(s) réussie(s) chez vous`);
  }
  score = Math.max(0, Math.min(100, score));
  const level = score >= 50 ? 'eleve' : score >= 25 ? 'moyen' : 'faible';
  return { score, level, reasons };
}

/**
 * End-of-day cash report.
 * À remettre = cash collecté − commission livreur. Always visible, never magic.
 * Example from the cahier des charges: 269 + 149 = 418, 2×20 = 40, à remettre 378.
 */
function cashReport(orders, commissionPerDelivery = 20) {
  const delivered = orders.filter((o) => o.status === 'livree');
  const collected = round2(delivered.reduce((s, o) => s + (Number(o.cashReceived) || 0), 0));
  const commission = round2(
    delivered.reduce(
      (s, o) => s + (o.commission != null ? Number(o.commission) : commissionPerDelivery),
      0
    )
  );
  return {
    deliveredCount: delivered.length,
    refusedCount: orders.filter((o) => o.status === 'refusee').length,
    returnsToBringBack: orders.filter((o) => o.status === 'refusee').length,
    collected,
    commission,
    toReturn: round2(collected - commission),
  };
}

/**
 * Real profit — the number that matters is profit per *collected* order.
 * net = collected − product cost (delivered) − ad cost − return fees
 *       − COD fee − livreur commission.
 */
function profitReport(orders, settings = {}) {
  const adCostPerOrder = Number(settings.adCostPerOrder) || 0;
  const returnFee = Number(settings.returnFee) || 0;
  const codFeePercent = Number(settings.codFeePercent) || 0;
  const commissionPerDelivery = Number(settings.commissionPerDelivery) || 0;

  const delivered = orders.filter((o) => o.status === 'livree');
  const refusedOrReturned = orders.filter((o) => ['refusee', 'retour_recue'].includes(o.status));
  const collected = round2(delivered.reduce((s, o) => s + (Number(o.cashReceived) || 0), 0));
  const productCost = round2(
    delivered.reduce(
      (s, o) => s + (o.items || []).reduce((a, i) => a + (Number(i.unitCost) || 0) * (i.qty || 1), 0),
      0
    )
  );
  const adCost = round2(adCostPerOrder * orders.length);
  const returnFees = round2(returnFee * refusedOrReturned.length);
  const codFees = round2((collected * codFeePercent) / 100);
  const commission = round2(
    delivered.reduce(
      (s, o) => s + (o.commission != null ? Number(o.commission) : commissionPerDelivery),
      0
    )
  );
  const netProfit = round2(collected - productCost - adCost - returnFees - codFees - commission);
  const costs = round2(adCost + returnFees + codFees + commission);
  return {
    ordersCount: orders.length,
    deliveredCount: delivered.length,
    refusedCount: refusedOrReturned.length,
    collected,
    productCost,
    adCost,
    returnFees,
    codFees,
    commission,
    netProfit,
    costPerCollectedOrder: delivered.length ? round2(costs / delivered.length) : 0,
    deliveryRate: rate(delivered.length, delivered.length + refusedOrReturned.length),
    refusalRate: rate(refusedOrReturned.length, delivered.length + refusedOrReturned.length),
  };
}

function rate(part, total) {
  return total ? Math.round((part / total) * 1000) / 10 : 0;
}

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Next confirmation relance: +2h, then next morning-ish steps. */
function nextRelance(attempts, from = new Date()) {
  const hours = [2, 4, 24, 24][Math.min(attempts, 3)] || 24;
  return new Date(from.getTime() + hours * 3600 * 1000);
}

/** Minimal CSV: parse with quoted fields, serialize with quoting.
 *  Tolerates a UTF-8 BOM and ';' delimiter (French Excel default). */
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  const s = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const firstLine = s.split('\n')[0] || '';
  const delim = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  const clean = rows.filter((r) => r.some((v) => String(v).trim() !== ''));
  if (!clean.length) return [];
  const headers = clean[0].map((h) => h.trim());
  return clean.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = (r[i] ?? '').trim(); });
    return obj;
  });
}

function toCsv(rows, headers) {
  const esc = (v) => {
    let s = v == null ? '' : String(v);
    // Spreadsheet formula injection: a cell starting with = + - @ (or tab/CR
    // before them) executes as a formula in Excel/Sheets. Neutralize with '.
    if (/^[\t\r ]*[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s.trim())) s = "'" + s;
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
}

/**
 * Stable fingerprint of one imported CSV row. Stored on the order with a
 * unique (sellerId, importKey) index so importing the same file twice can
 * never create duplicates — even after the first copy was delivered.
 * A genuinely repeated identical order can pass allowDuplicate=1 in the CSV,
 * which salts the fingerprint with a random suffix at import time.
 */
function importFingerprint(parts) {
  const crypto = require('crypto');
  const canonical = parts.map((p) => String(p ?? '').trim().toLowerCase()).join('|');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}


/**
 * Derive balances from ledger entries (pure; entries are the source of truth).
 * Wassel records/reconciles only — these numbers describe cash held by
 * livreurs/providers and owed to the seller, never money held by Wassel.
 * - expected:   COD amounts expected (posted when a parcel goes out)
 * - collected:  cash actually collected at delivery
 * - deliveryFees / commissions: recorded charges
 * - sellerDue:  collected - commission (+ signed corrections)
 * - reported:   cash livreurs say they will hand over
 * - confirmedHandovers: cash the seller confirmed receiving (handover kind)
 * - settlements: external-provider settlements recorded as received
 * - discrepancies: signed mismatch total (confirmed - reported etc.)
 * - outstanding: sellerDue - confirmedHandovers - settlements
 */
function ledgerBalances(entries) {
  const sum = (type, pred) => round2(entries
    .filter((e) => e.type === type && (!pred || pred(e)))
    .reduce((a, e) => a + (Number(e.amount) || 0), 0));
  const collected = sum('cash_collected');
  const commissions = sum('commission');
  // A correction aimed at cod_expected (refused parcel) nets the expectation,
  // it must not reduce what the seller is due. Other corrections adjust due.
  const corrections = sum('correction', (e) => !e.meta || e.meta.appliesTo !== 'cod_expected');
  const expectedCorrections = sum('correction', (e) => e.meta && e.meta.appliesTo === 'cod_expected');
  const sellerDueEntries = entries.filter((e) => e.type === 'seller_due');
  const sellerDue = sellerDueEntries.length
    ? round2(sum('seller_due') + corrections)
    : round2(collected - commissions + corrections);
  const confirmedHandovers = sum('settlement_recorded', (e) => e.meta && e.meta.kind === 'handover_confirm');
  // Phase 2: company settlements confirmed by the seller reduce outstanding
  // exactly like provider settlements. Courier->company handovers are a
  // separate leg (courierOutstanding), never double-counted here.
  const settlements = round2(
    sum('settlement_recorded', (e) => !e.meta || e.meta.kind !== 'handover_confirm')
    + sum('company_settlement')
  );
  return {
    expected: round2(sum('cod_expected') + expectedCorrections),
    collected,
    deliveryFees: sum('delivery_fee'),
    commissions,
    sellerDue,
    corrections,
    reported: sum('cash_handover'),
    confirmedHandovers,
    settlements,
    discrepancies: sum('discrepancy'),
    companyFees: sum('company_fee'),
    courierHandovers: sum('courier_handover'),
    companySettlements: sum('company_settlement'),
    outstanding: round2(sellerDue - confirmedHandovers - settlements),
    entriesCount: entries.length,
  };
}

/** Phase 2 shipment lifecycle. No going backwards; same status = 409. */
const SHIPMENT_TRANSITIONS = {
  dispatched: ['accepted', 'rejected'],
  accepted: ['assigned', 'rejected'],
  assigned: ['out_for_delivery'],
  out_for_delivery: ['delivered', 'refused'],
  refused: ['returned'],
  returned: ['returned_to_seller'],
  delivered: [],
  rejected: [],
  returned_to_seller: [],
};
const SHIPMENT_LABELS = {
  dispatched: 'Envoyé à la société', accepted: 'Accepté', rejected: 'Refusé par la société',
  assigned: 'Assigné au livreur', out_for_delivery: 'En livraison', delivered: 'Livré',
  refused: 'Refusé par le client', returned: 'Retour au hub', returned_to_seller: 'Retour reçu par le vendeur',
};
function assertShipmentTransition(current, next) {
  if (!SHIPMENT_TRANSITIONS[next] && next !== 'delivered') throw new DomainError(400, `Statut expédition inconnu: ${next}`);
  if (current === next) throw new DomainError(409, `Déjà « ${SHIPMENT_LABELS[next] || next} » — scan en double bloqué.`);
  const allowed = SHIPMENT_TRANSITIONS[current] || [];
  if (!allowed.includes(next)) {
    throw new DomainError(400, `Transition impossible: ${SHIPMENT_LABELS[current] || current} → ${SHIPMENT_LABELS[next] || next}.`);
  }
  return true;
}

module.exports = {
  SHIPMENT_TRANSITIONS, SHIPMENT_LABELS, assertShipmentTransition,
  STATUSES, STATUS_LABELS, TRANSITIONS, TERMINAL, REFUSAL_REASONS, SOURCES,
  DomainError, assertTransition, normalizePhone, isValidMoroccanPhone,
  riskScore, cashReport, profitReport, ledgerBalances, nextRelance, parseCsv, toCsv, importFingerprint, round2, rate,
};
