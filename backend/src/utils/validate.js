'use strict';
/**
 * Input validation helpers. Every value coming from a request body/query is
 * untrusted: it may be an object/array (NoSQL-injection-shaped), NaN, negative
 * where money is expected, or absurdly long. Routes must pass user input
 * through these helpers instead of trusting types.
 */
const { DomainError } = require('./domain');

function bad(message) { throw new DomainError(400, message); }

/** Required/optional trimmed string with a hard length cap. Rejects objects. */
function str(value, { field = 'Champ', required = false, max = 200, min = 0 } = {}) {
  if (value == null || value === '') {
    if (required) bad(`${field} requis.`);
    return '';
  }
  if (typeof value !== 'string' && typeof value !== 'number') bad(`${field} invalide.`);
  const s = String(value).trim();
  if (required && s.length < Math.max(1, min)) bad(`${field} requis.`);
  if (s.length > max) bad(`${field} trop long (max ${max} caractères).`);
  return s;
}

/** Finite number in [min, max]. Rejects booleans/objects/NaN/Infinity. */
function num(value, { field = 'Valeur', min = 0, max = 1_000_000, required = false, fallback = null } = {}) {
  if (value == null || value === '') {
    if (required) bad(`${field} requis.`);
    return fallback;
  }
  if (typeof value === 'boolean' || typeof value === 'object') bad(`${field} invalide.`);
  const n = Number(value);
  if (!Number.isFinite(n)) bad(`${field} invalide.`);
  if (n < min || n > max) bad(`${field} hors limites (${min}–${max}).`);
  return Math.round(n * 100) / 100;
}

/** Integer in [min, max] (stock, quantities). */
function int(value, opts = {}) {
  const n = num(value, opts);
  if (n == null) return n;
  if (!Number.isInteger(n)) bad(`${opts.field || 'Valeur'} doit être un entier.`);
  return n;
}

function email(value) {
  const e = str(value, { field: 'Email', required: true, max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) bad('Email invalide.');
  return e;
}

function password(value) {
  if (typeof value !== 'string' || value.length < 8) {
    bad('Mot de passe: 8 caractères minimum.');
  }
  // bcrypt silently truncates past 72 bytes; reject instead of pretending.
  if (Buffer.byteLength(value, 'utf8') > 72) bad('Mot de passe trop long (72 octets max).');
  return value;
}

const OBJECT_ID = /^[a-f\d]{24}$/i;
function objectId(value, field = 'Identifiant') {
  const s = str(value, { field, required: true, max: 24 });
  if (!OBJECT_ID.test(s)) bad(`${field} invalide.`);
  return s;
}
function isObjectId(value) { return typeof value === 'string' && OBJECT_ID.test(value); }

/** Escape user text before putting it in a RegExp (search box). */
function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** YYYY-MM-DD that is a real calendar date, else 400. */
function dateStr(value, field = 'Date') {
  const s = str(value, { field, required: true, max: 10 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) bad(`${field} invalide (AAAA-MM-JJ).`);
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) bad(`${field} invalide.`);
  return s;
}

module.exports = { str, num, int, email, password, objectId, isObjectId, escapeRegExp, dateStr };
