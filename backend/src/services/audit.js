'use strict';
/** Append-only audit + Idempotency-Key replay store (Phase 2). */
const { AuditLog, IdempotencyRecord } = require('../models');
const v = require('../utils/validate');

async function audit({ orgId, actorId, action, entity, entityId, fromStatus = '', toStatus = '', meta = {} }) {
  try {
    return await AuditLog.create({ orgId, actorId, action, entity, entityId, fromStatus, toStatus, meta });
  } catch (err) {
    console.error('[wassel] audit failed:', err.message); // never block the operation
    return null;
  }
}

function idempotencyKeyOf(req) {
  const raw = req.headers['idempotency-key'];
  if (!raw) return null;
  return v.str(String(raw), { field: 'Idempotency-Key', max: 160 });
}

/** Returns stored {statusCode, response} for replay, or null. */
async function idempotencyReplay(orgId, key, route) {
  if (!key) return null;
  const rec = await IdempotencyRecord.findOne({ orgId, key, route }).lean();
  return rec ? { statusCode: rec.statusCode, response: rec.response } : null;
}

async function idempotencyStore(orgId, key, route, statusCode, response) {
  if (!key) return;
  try {
    await IdempotencyRecord.create({ orgId, key, route, statusCode, response });
  } catch (err) {
    if (!err || err.code !== 11000) console.error('[wassel] idempotency store failed:', err.message);
  }
}

/** Fee snapshot from a fee agreement for a city + COD amount. */
function feeSnapshotFor(fees, city, codAmount) {
  const { round2 } = require('../utils/domain');
  const f = fees || {};
  const preset = (f.cityFees || []).find(
    (c) => c.city && city && c.city.toLowerCase() === String(city).toLowerCase()
  );
  const deliveryFee = round2(preset ? preset.fee : (f.deliveryFeeDefault ?? 20));
  const codFee = round2((Number(codAmount) || 0) * (Number(f.codFeePercent) || 0) / 100);
  return {
    deliveryFee, codFee,
    returnFee: round2(f.returnFee || 0),
    totalFee: round2(deliveryFee + codFee),
  };
}

function parseFees(input, fallback = {}) {
  if (!input || typeof input !== 'object') return fallback;
  const out = { ...fallback };
  if (input.deliveryFeeDefault !== undefined) {
    out.deliveryFeeDefault = v.num(input.deliveryFeeDefault, { field: 'Frais de livraison par défaut', required: true, max: 100000 });
  }
  if (input.returnFee !== undefined) {
    out.returnFee = v.num(input.returnFee, { field: 'Frais de retour', required: true, max: 100000 });
  }
  if (input.codFeePercent !== undefined) {
    out.codFeePercent = v.num(input.codFeePercent, { field: 'Commission COD %', required: true, max: 100 });
  }
  if (input.cityFees !== undefined) {
    if (!Array.isArray(input.cityFees) || input.cityFees.length > 100) {
      const { DomainError } = require('../utils/domain');
      throw new DomainError(400, 'cityFees: liste de 100 villes max.');
    }
    out.cityFees = input.cityFees.map((c) => ({
      city: v.str(c && c.city, { field: 'Ville', required: true, max: 80 }),
      fee: v.num(c && c.fee, { field: 'Frais ville', required: true, max: 100000 }),
    }));
  }
  return out;
}

function parseZones(input) {
  if (input === undefined) return undefined;
  const list = Array.isArray(input) ? input : String(input).split(',');
  if (list.length > 100) {
    const { DomainError } = require('../utils/domain');
    throw new DomainError(400, 'Zones: 100 max.');
  }
  return list.map((z) => v.str(z, { field: 'Zone', max: 80 })).filter(Boolean);
}

module.exports = { audit, idempotencyKeyOf, idempotencyReplay, idempotencyStore, feeSnapshotFor, parseFees, parseZones };
