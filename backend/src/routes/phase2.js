'use strict';
/**
 * Phase 2 — delivery company operations.
 * Company org/staff/zones/fees, seller<->company partnerships, Shipment
 * entity (dispatch/accept/assign/attempts/returns), company finance on the
 * immutable ledger, disputes, audit log, Idempotency-Key replay.
 * Money rule: Wassel records and reconciles only. No wallet, no custody,
 * no transfers. No carrier API is connected; partner companies work inside
 * Wassel. Cross-org access exists ONLY through an active partnership +
 * shipment, scoped from the authenticated membership, never client input.
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const {
  User, Organization, Membership, Partnership, Shipment, Order,
  Handover, CompanySettlement, Dispute, AuditLog, LedgerEntry, ATTEMPT_REASONS,
} = require('../models');
const { requireAuth } = require('../middleware/auth');
const { wrap, publicUser } = require('../utils/http');
const {
  DomainError, round2, assertShipmentTransition, SHIPMENT_LABELS, REFUSAL_REASONS,
} = require('../utils/domain');
const v = require('../utils/validate');
const { rateLimit } = require('../utils/rateLimit');
const ledger = require('../services/ledger');
const { requireOrg, resolveOrg, ensureMembership, publicOrg } = require('../services/org');
const {
  audit, idempotencyKeyOf, idempotencyReplay, idempotencyStore,
  feeSnapshotFor, parseFees, parseZones,
} = require('../services/audit');
const { transitionOrder, stockPlan, applyStockPlan } = require('./orders');

const router = express.Router();
router.use(requireAuth);
const writeLimit = rateLimit({
  windowMs: 15 * 60 * 1000, max: 300,
  keyFn: (req) => `phase2:${req.user ? req.user.id : req.ip}`,
});

const TERMINAL_SHIPMENT = ['delivered', 'rejected', 'returned_to_seller'];

function orgIdInput(req) {
  return (req.body && req.body.orgId) || req.query.orgId || null;
}
function companyCtx(req, roles) {
  return requireOrg(req, 'company', roles, orgIdInput(req));
}
function sellerCtx(req, roles) {
  return requireOrg(req, 'seller', roles, orgIdInput(req));
}

/** Idempotency-Key replay wrapper: returns true if response already sent. */
async function replayIfAny(req, res, orgId, route) {
  const key = idempotencyKeyOf(req);
  req.__idemKey = key;
  if (!key) return false;
  const hit = await idempotencyReplay(orgId, key, route);
  if (!hit) return false;
  res.status(hit.statusCode).json({ ...hit.response, idempotentReplay: true });
  return true;
}
async function sendIdempotent(req, res, orgId, route, statusCode, payload) {
  await idempotencyStore(orgId, req.__idemKey, route, statusCode, payload);
  return res.status(statusCode).json(payload);
}

/* ---------------- Company profile / staff / dashboard ---------------- */

router.get('/company/profile', wrap(async (req, res) => {
  const { organization, membership } = companyCtx(req);
  res.json({ company: publicOrg(organization, membership) });
}));

router.patch('/company/profile', writeLimit, wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner']);
  const b = req.body || {};
  const set = {};
  if (b.name !== undefined) set.name = v.str(b.name, { field: 'Nom société', required: true, max: 120 });
  if (b.phone !== undefined) set.phone = v.str(b.phone, { field: 'Téléphone', max: 20 });
  if (b.city !== undefined) set.city = v.str(b.city, { field: 'Ville', max: 80 });
  if (b.zones !== undefined) set.zones = parseZones(b.zones);
  if (b.fees !== undefined) {
    const current = organization.fees ? JSON.parse(JSON.stringify(organization.fees)) : {};
    set.fees = parseFees(b.fees, current);
  }
  const updated = await Organization.findOneAndUpdate(
    { _id: organization._id, type: 'company' }, { $set: set }, { new: true, runValidators: true }
  );
  await audit({ orgId: organization._id, actorId: req.user.id, action: 'company.profile_update', entity: 'Organization', entityId: organization._id });
  res.json({ company: publicOrg(updated, { role: 'owner' }) });
}));

router.get('/company/staff', wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner', 'dispatcher']);
  const memberships = await Membership.find({ orgId: organization._id }).lean();
  const users = await User.find({ _id: { $in: memberships.map((m) => m.userId) } }).lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  res.json({
    staff: memberships.map((m) => ({
      user: byId.get(String(m.userId)) ? publicUser(byId.get(String(m.userId))) : null,
      role: m.role, status: m.status,
    })).filter((s) => s.user),
  });
}));

/** Owner creates dispatcher / courier accounts. */
router.post('/company/staff', writeLimit, wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner']);
  const b = req.body || {};
  const role = b.role === 'dispatcher' ? 'dispatcher' : b.role === 'livreur' ? 'livreur' : null;
  if (!role) throw new DomainError(400, 'Rôle requis: dispatcher ou livreur.');
  const name = v.str(b.name, { field: 'Nom', required: true, max: 120 });
  const email = v.email(b.email);
  const phone = v.str(b.phone, { field: 'Téléphone', max: 20 });
  const password = v.password(b.password);
  if (await User.findOne({ email })) throw new DomainError(409, 'Un compte existe déjà avec cet email.');
  const user = await User.create({
    name, email, phone,
    role: role === 'dispatcher' ? 'company' : 'livreur',
    sellerId: null,
    commissionPerDelivery: v.num(b.commissionPerDelivery, { field: 'Commission', min: 0, max: 100000, fallback: 20 }),
    passwordHash: await bcrypt.hash(password, 10),
  });
  await ensureMembership(user._id, organization._id, role);
  await audit({ orgId: organization._id, actorId: req.user.id, action: 'company.staff_create', entity: 'User', entityId: user._id, meta: { role } });
  res.status(201).json({ user: publicUser(user), role });
}));

/** Deactivate / reactivate staff: deactivated token stops working (401). */
router.patch('/company/staff/:userId', writeLimit, wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner']);
  const userId = v.objectId(req.params.userId, 'Utilisateur');
  if (userId === req.user.id) throw new DomainError(400, 'Tu ne peux pas te désactiver toi-même.');
  const membership = await Membership.findOne({ orgId: organization._id, userId });
  if (!membership || membership.role === 'owner') throw new DomainError(404, 'Membre introuvable.');
  const active = req.body && req.body.active !== false;
  membership.status = active ? 'active' : 'inactive';
  await membership.save();
  await User.updateOne({ _id: userId }, { $set: { active } });
  await audit({
    orgId: organization._id, actorId: req.user.id,
    action: active ? 'company.staff_activate' : 'company.staff_deactivate',
    entity: 'User', entityId: userId,
  });
  res.json({ userId, active, role: membership.role });
}));

router.get('/company/dashboard', wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner', 'dispatcher']);
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0);
  const [byStatus, today, balances, partners] = await Promise.all([
    Shipment.aggregate([
      { $match: { companyOrgId: organization._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Shipment.countDocuments({ companyOrgId: organization._id, createdAt: { $gte: startOfDay } }),
    ledger.companyBalances(organization._id),
    Partnership.countDocuments({ companyOrgId: organization._id, status: 'active' }),
  ]);
  const counts = {};
  for (const row of byStatus) counts[row._id] = row.count;
  res.json({
    dashboard: {
      shipmentsToday: today,
      byStatus: counts,
      inTransit: (counts.assigned || 0) + (counts.out_for_delivery || 0),
      delivered: counts.delivered || 0,
      refused: counts.refused || 0,
      activePartners: partners,
      collected: balances.totals.collected,
      companyFees: balances.totals.companyFees,
      dueToSellers: balances.totals.sellerDue,
      settledToSellers: balances.totals.companySettlements,
      outstandingToSellers: round2(balances.totals.sellerDue - balances.totals.companySettlements),
      courierOutstanding: balances.byCourier,
    },
  });
}));

/* ---------------- Partnerships ---------------- */

async function publicPartnership(p) {
  const [sellerOrg, companyOrg] = await Promise.all([
    Organization.findById(p.sellerOrgId).select('name code type city phone').lean(),
    Organization.findById(p.companyOrgId).select('name code type city phone zones fees').lean(),
  ]);
  return {
    id: String(p._id), status: p.status,
    sellerOrg: sellerOrg && { id: String(sellerOrg._id), name: sellerOrg.name, code: sellerOrg.code },
    companyOrg: companyOrg && {
      id: String(companyOrg._id), name: companyOrg.name, code: companyOrg.code,
      city: companyOrg.city, zones: companyOrg.zones, fees: companyOrg.fees,
    },
    invitedByOrgId: String(p.invitedByOrgId),
    feeAgreement: p.feeAgreement, note: p.note, createdAt: p.createdAt,
  };
}

router.get('/partnerships', wrap(async (req, res) => {
  const seller = resolveOrg(req, 'seller');
  const company = resolveOrg(req, 'company');
  const orgIds = [seller, company].filter(Boolean).map((m) => m.organization._id);
  if (!orgIds.length) throw new DomainError(403, 'Aucune organisation.');
  const list = await Partnership.find({
    $or: [{ sellerOrgId: { $in: orgIds } }, { companyOrgId: { $in: orgIds } }],
  }).sort({ createdAt: -1 }).limit(200);
  res.json({ partnerships: await Promise.all(list.map(publicPartnership)) });
}));

/**
 * Invite by org code or owner email. Seller invites a company, or a company
 * invites a seller. The other side accepts; fees snapshot at invite/accept.
 */
router.post('/partnerships/invite', writeLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const code = v.str(b.code, { field: 'Code organisation', max: 16 }).toUpperCase();
  const email = b.email ? v.email(b.email) : '';
  if (!code && !email) throw new DomainError(400, 'Code (CMP-…/SLR-…) ou email requis.');
  let targetOrg = null;
  if (code) targetOrg = await Organization.findOne({ code });
  if (!targetOrg && email) {
    const owner = await User.findOne({ email }).select('_id');
    if (owner) {
      targetOrg = await Organization.findOne({
        ownerId: owner._id, type: code.startsWith('SLR') ? 'seller' : 'company',
      }) || await Organization.findOne({ ownerId: owner._id });
    }
  }
  if (!targetOrg) throw new DomainError(404, 'Organisation introuvable avec ce code/email.');
  let sellerOrg; let companyOrg; let inviterOrg;
  if (targetOrg.type === 'company') {
    const ctx = sellerCtx(req, ['owner']);
    sellerOrg = ctx.organization; companyOrg = targetOrg; inviterOrg = sellerOrg;
  } else {
    const ctx = companyCtx(req, ['owner']);
    companyOrg = ctx.organization; sellerOrg = targetOrg; inviterOrg = companyOrg;
  }
  const existing = await Partnership.findOne({ sellerOrgId: sellerOrg._id, companyOrgId: companyOrg._id });
  if (existing && ['invited', 'active'].includes(existing.status)) {
    throw new DomainError(409, `Partenariat déjà ${existing.status === 'active' ? 'actif' : 'en attente'}.`);
  }
  const companyFull = await Organization.findById(companyOrg._id);
  const fees = parseFees(b.fees, JSON.parse(JSON.stringify(companyFull.fees || {})));
  let partnership;
  if (existing) { // re-invite after rejected/suspended
    existing.status = 'invited';
    existing.invitedByOrgId = inviterOrg._id;
    existing.feeAgreement = fees;
    existing.note = v.str(b.note, { field: 'Note', max: 300 });
    partnership = await existing.save();
  } else {
    partnership = await Partnership.create({
      sellerOrgId: sellerOrg._id, companyOrgId: companyOrg._id,
      sellerId: sellerOrg.ownerId, status: 'invited',
      invitedByOrgId: inviterOrg._id, feeAgreement: fees,
      note: v.str(b.note, { field: 'Note', max: 300 }),
    });
  }
  await audit({ orgId: inviterOrg._id, actorId: req.user.id, action: 'partnership.invite', entity: 'Partnership', entityId: partnership._id, toStatus: 'invited' });
  res.status(201).json({ partnership: await publicPartnership(partnership) });
}));

async function findMyPartnership(req, id) {
  const partnership = await Partnership.findById(v.objectId(id, 'Partenariat'));
  if (!partnership) throw new DomainError(404, 'Partenariat introuvable.');
  const mine = (req.memberships || []).some((m) =>
    String(m.organization._id) === String(partnership.sellerOrgId)
    || String(m.organization._id) === String(partnership.companyOrgId));
  if (!mine) throw new DomainError(404, 'Partenariat introuvable.');
  return partnership;
}

router.post('/partnerships/:id/respond', writeLimit, wrap(async (req, res) => {
  const partnership = await findMyPartnership(req, req.params.id);
  const accept = req.body && req.body.accept === true;
  const myOrgIds = (req.memberships || [])
    .filter((m) => m.membership.role === 'owner')
    .map((m) => String(m.organization._id));
  if (myOrgIds.includes(String(partnership.invitedByOrgId))) {
    throw new DomainError(403, 'C\'est l\'autre partie qui doit répondre à l\'invitation.');
  }
  if (!myOrgIds.includes(String(partnership.sellerOrgId))
    && !myOrgIds.includes(String(partnership.companyOrgId))) {
    throw new DomainError(403, 'Seul le propriétaire peut répondre.');
  }
  if (partnership.status !== 'invited') throw new DomainError(409, 'Invitation déjà traitée.');
  const from = partnership.status;
  partnership.status = accept ? 'active' : 'rejected';
  if (accept && req.body && req.body.fees) {
    partnership.feeAgreement = parseFees(req.body.fees, JSON.parse(JSON.stringify(partnership.feeAgreement || {})));
  }
  await partnership.save();
  await audit({
    orgId: partnership.companyOrgId, actorId: req.user.id,
    action: accept ? 'partnership.accept' : 'partnership.reject',
    entity: 'Partnership', entityId: partnership._id, fromStatus: from, toStatus: partnership.status,
  });
  res.json({ partnership: await publicPartnership(partnership) });
}));

router.post('/partnerships/:id/suspend', writeLimit, wrap(async (req, res) => {
  const partnership = await findMyPartnership(req, req.params.id);
  const suspend = !req.body || req.body.suspend !== false;
  if (suspend && partnership.status !== 'active') throw new DomainError(409, 'Seul un partenariat actif peut être suspendu.');
  if (!suspend && partnership.status !== 'suspended') throw new DomainError(409, 'Partenariat non suspendu.');
  const from = partnership.status;
  partnership.status = suspend ? 'suspended' : 'active';
  await partnership.save();
  await audit({
    orgId: partnership.companyOrgId, actorId: req.user.id,
    action: suspend ? 'partnership.suspend' : 'partnership.reactivate',
    entity: 'Partnership', entityId: partnership._id, fromStatus: from, toStatus: partnership.status,
  });
  res.json({ partnership: await publicPartnership(partnership) });
}));

/* ---------------- Shipments ---------------- */

function maskClient(client) {
  const phone = client.phone || '';
  return {
    name: client.name, city: client.city,
    phone: phone ? `${phone.slice(0, 2)}••••${phone.slice(-2)}` : '',
    phone2: '', address: '•••', landmark: '',
  };
}

/** Shipment view: client PII full only while active (data minimization). */
async function publicShipment(shipment, viewerOrgType) {
  const order = await Order.findById(shipment.orderId)
    .select('number client items total status deliveryFee').lean();
  const closed = TERMINAL_SHIPMENT.includes(shipment.status);
  const client = order ? order.client : {};
  return {
    id: String(shipment._id), code: shipment.code, status: shipment.status,
    statusLabel: SHIPMENT_LABELS[shipment.status],
    orderId: String(shipment.orderId), orderStatus: order ? order.status : null,
    sellerOrgId: String(shipment.sellerOrgId), companyOrgId: String(shipment.companyOrgId),
    partnershipId: String(shipment.partnershipId),
    codAmount: shipment.codAmount, city: shipment.city,
    feeSnapshot: shipment.feeSnapshot,
    assignedCourierId: shipment.assignedCourierId ? String(shipment.assignedCourierId) : null,
    cashCollected: shipment.cashCollected, refusalReason: shipment.refusalReason,
    rejectReason: shipment.rejectReason,
    attempts: shipment.attempts, history: shipment.history,
    client: viewerOrgType === 'seller' || !closed ? client : maskClient(client),
    items: order ? order.items.map((i) => ({ name: i.name, variant: i.variant, qty: i.qty })) : [],
    createdAt: shipment.createdAt, deliveredAt: shipment.deliveredAt,
  };
}

/** Scope filter from memberships: seller own, company theirs, courier assigned. */
function shipmentScope(req) {
  const scopes = [];
  for (const m of req.memberships || []) {
    if (m.organization.type === 'seller') scopes.push({ sellerOrgId: m.organization._id });
    else if (m.membership.role === 'livreur') {
      scopes.push({ companyOrgId: m.organization._id, assignedCourierId: req.user.id });
    } else scopes.push({ companyOrgId: m.organization._id });
  }
  return scopes;
}

async function findVisibleShipment(req, idOrCode) {
  const key = String(idOrCode || '');
  const byKey = v.isObjectId(key) ? { _id: key } : { code: key.toUpperCase() };
  const scopes = shipmentScope(req);
  if (!scopes.length) throw new DomainError(404, 'Expédition introuvable.');
  const shipment = await Shipment.findOne({ ...byKey, $or: scopes }).sort({ createdAt: -1 });
  if (!shipment) throw new DomainError(404, 'Expédition introuvable (ou pas à toi).');
  return shipment;
}

function viewerType(req, shipment) {
  const mine = (req.memberships || []).find((m) =>
    String(m.organization._id) === String(shipment.sellerOrgId));
  return mine ? 'seller' : 'company';
}

/** Seller dispatches a confirmed/prepared order to a partner company. */
router.post('/shipments/dispatch', writeLimit, wrap(async (req, res) => {
  const { organization: sellerOrg } = sellerCtx(req, ['owner', 'member']);
  const b = req.body || {};
  const route = 'POST /shipments/dispatch';
  if (await replayIfAny(req, res, sellerOrg._id, route)) return;
  const partnership = await Partnership.findById(v.objectId(b.partnershipId, 'Partenariat'));
  if (!partnership || String(partnership.sellerOrgId) !== String(sellerOrg._id)) {
    throw new DomainError(404, 'Partenariat introuvable.');
  }
  if (partnership.status !== 'active') {
    throw new DomainError(403, 'Partenariat non actif: aucun échange d\'expéditions possible.');
  }
  const orderKey = b.orderId || b.code;
  const order = await Order.findOne({
    sellerId: req.user.role === 'vendeur' ? req.user.id : partnership.sellerId,
    ...(v.isObjectId(String(orderKey || '')) ? { _id: orderKey } : { number: String(orderKey || '').toUpperCase() }),
  });
  if (!order) throw new DomainError(404, 'Commande introuvable.');
  if (order.status === 'confirmee') {
    await transitionOrder(req, order, 'preparee', {}); // stock deduct, existing logic
    order.status = 'preparee';
  }
  if (order.status !== 'preparee') {
    throw new DomainError(400, `Commande ${order.number} non dispatchable (statut: ${order.status}). Prépare-la d'abord.`);
  }
  const active = await Shipment.findOne({
    orderId: order._id,
    status: { $in: ['dispatched', 'accepted', 'assigned', 'out_for_delivery', 'refused', 'returned'] },
  });
  if (active) throw new DomainError(409, 'Cette commande a déjà une expédition active.');
  let shipment;
  try {
    shipment = await Shipment.create({
      orderId: order._id, sellerId: order.sellerId,
      sellerOrgId: sellerOrg._id, companyOrgId: partnership.companyOrgId,
      partnershipId: partnership._id, code: order.number,
      status: 'dispatched', codAmount: order.total, city: order.client.city,
      feeSnapshot: feeSnapshotFor(partnership.feeAgreement, order.client.city, order.total),
      history: [{ by: req.user.id, from: '', to: 'dispatched', label: 'Envoyé à la société partenaire' }],
    });
  } catch (err) {
    if (err && err.code === 11000) throw new DomainError(409, 'Cette commande a déjà une expédition active.');
    throw err;
  }
  await Order.updateOne({ _id: order._id }, {
    $set: { activeShipmentId: shipment._id, companyOrgId: partnership.companyOrgId },
    $push: { events: { by: req.user.id, kind: 'note', label: 'Expédiée via société partenaire (en attente d\'acceptation)' } },
  });
  await audit({
    orgId: partnership.companyOrgId, actorId: req.user.id, action: 'shipment.dispatch',
    entity: 'Shipment', entityId: shipment._id, toStatus: 'dispatched',
    meta: { sellerOrgId: String(sellerOrg._id) },
  });
  return sendIdempotent(req, res, sellerOrg._id, route, 201,
    { shipment: await publicShipment(shipment, 'seller') });
}));

router.get('/shipments', wrap(async (req, res) => {
  const scopes = shipmentScope(req);
  if (!scopes.length) return res.json({ shipments: [] });
  const filter = { $or: scopes };
  if (req.query.status) filter.status = v.str(req.query.status, { field: 'Statut', max: 40 });
  const list = await Shipment.find(filter).sort({ createdAt: -1 }).limit(500);
  const shipments = [];
  for (const s of list) shipments.push(await publicShipment(s, viewerType(req, s)));
  return res.json({ shipments });
}));

router.get('/shipments/scan/:code', wrap(async (req, res) => {
  const shipment = await findVisibleShipment(req, req.params.code);
  res.json({ shipment: await publicShipment(shipment, viewerType(req, shipment)) });
}));

router.get('/shipments/:id', wrap(async (req, res) => {
  const shipment = await findVisibleShipment(req, req.params.id);
  res.json({ shipment: await publicShipment(shipment, viewerType(req, shipment)) });
}));

async function claimShipment(shipment, from, set, historyLabel, actorId) {
  const claimed = await Shipment.findOneAndUpdate(
    { _id: shipment._id, status: from },
    {
      $set: set,
      $push: { history: { by: actorId, from, to: set.status || from, label: historyLabel } },
    },
    { new: true }
  );
  if (!claimed) {
    const current = await Shipment.findById(shipment._id).select('status');
    if (current && current.status === set.status) {
      throw new DomainError(409, `Déjà « ${SHIPMENT_LABELS[set.status]} » — scan en double bloqué.`);
    }
    throw new DomainError(409, 'L\'expédition vient de changer de statut, recharge.');
  }
  return claimed;
}

async function assertCourierOfCompany(companyOrgId, courierId) {
  const id = v.objectId(courierId, 'Livreur');
  const membership = await Membership.findOne({
    orgId: companyOrgId, userId: id, role: 'livreur', status: 'active',
  });
  if (!membership) throw new DomainError(400, 'Livreur introuvable dans cette société.');
  return id;
}

async function acceptOne(req, shipment) {
  assertShipmentTransition(shipment.status, 'accepted');
  const claimed = await claimShipment(shipment, shipment.status,
    { status: 'accepted' }, 'Accepté par la société', req.user.id);
  await ledger.postShipmentExpected(claimed, req.user.id);
  await audit({
    orgId: claimed.companyOrgId, actorId: req.user.id, action: 'shipment.accept',
    entity: 'Shipment', entityId: claimed._id, fromStatus: 'dispatched', toStatus: 'accepted',
  });
  return claimed;
}

router.post('/shipments/:id/accept', writeLimit, wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner', 'dispatcher']);
  const shipment = await Shipment.findOne({ _id: v.objectId(req.params.id, 'Expédition'), companyOrgId: organization._id });
  if (!shipment) throw new DomainError(404, 'Expédition introuvable.');
  const route = `POST /shipments/${shipment._id}/accept`;
  if (await replayIfAny(req, res, organization._id, route)) return;
  const claimed = await acceptOne(req, shipment);
  return sendIdempotent(req, res, organization._id, route, 200,
    { shipment: await publicShipment(claimed, 'company') });
}));

router.post('/shipments/bulk-accept', writeLimit, wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner', 'dispatcher']);
  const ids = Array.isArray(req.body && req.body.shipmentIds) ? req.body.shipmentIds.slice(0, 200) : [];
  if (!ids.length) throw new DomainError(400, 'shipmentIds requis.');
  const results = [];
  for (const id of ids) {
    try {
      const shipment = await Shipment.findOne({ _id: v.objectId(id, 'Expédition'), companyOrgId: organization._id });
      if (!shipment) throw new DomainError(404, 'Introuvable.');
      const claimed = await acceptOne(req, shipment);
      results.push({ id: String(claimed._id), ok: true, status: claimed.status });
    } catch (err) {
      results.push({ id: String(id), ok: false, error: err.message });
    }
  }
  res.json({ results, accepted: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length });
}));

router.post('/shipments/:id/reject', writeLimit, wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner', 'dispatcher']);
  const shipment = await Shipment.findOne({ _id: v.objectId(req.params.id, 'Expédition'), companyOrgId: organization._id });
  if (!shipment) throw new DomainError(404, 'Expédition introuvable.');
  assertShipmentTransition(shipment.status, 'rejected');
  const reason = v.str(req.body && req.body.reason, { field: 'Raison', max: 300 });
  const from = shipment.status;
  const claimed = await claimShipment(shipment, from,
    { status: 'rejected', rejectReason: reason }, `Refusé par la société${reason ? ': ' + reason : ''}`, req.user.id);
  await ledger.postShipmentRefusal(claimed, req.user.id); // reverse expectation if posted
  await Order.updateOne({ _id: claimed.orderId }, {
    $set: { activeShipmentId: null },
    $push: { events: { by: req.user.id, kind: 'note', label: 'Expédition refusée par la société — commande re-dispatchable' } },
  });
  await audit({
    orgId: organization._id, actorId: req.user.id, action: 'shipment.reject',
    entity: 'Shipment', entityId: claimed._id, fromStatus: from, toStatus: 'rejected',
  });
  res.json({ shipment: await publicShipment(claimed, 'company') });
}));

async function assignOne(req, organization, shipment, courierId) {
  if (!['accepted', 'assigned'].includes(shipment.status)) {
    throw new DomainError(400, `Assignation impossible au statut ${shipment.status}.`);
  }
  const from = shipment.status;
  const claimed = await Shipment.findOneAndUpdate(
    { _id: shipment._id, companyOrgId: organization._id, status: from },
    {
      $set: { status: 'assigned', assignedCourierId: courierId },
      $push: { history: { by: req.user.id, from, to: 'assigned', label: from === 'assigned' ? 'Réassigné à un autre livreur' : 'Assigné au livreur' } },
    },
    { new: true }
  );
  if (!claimed) throw new DomainError(409, 'L\'expédition vient de changer, recharge.');
  await audit({
    orgId: organization._id, actorId: req.user.id,
    action: from === 'assigned' ? 'shipment.reassign' : 'shipment.assign',
    entity: 'Shipment', entityId: claimed._id, fromStatus: from, toStatus: 'assigned',
    meta: { courierId: String(courierId) },
  });
  return claimed;
}

router.post('/shipments/:id/assign', writeLimit, wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner', 'dispatcher']);
  const shipment = await Shipment.findOne({ _id: v.objectId(req.params.id, 'Expédition'), companyOrgId: organization._id });
  if (!shipment) throw new DomainError(404, 'Expédition introuvable.');
  const courierId = await assertCourierOfCompany(organization._id, req.body && req.body.courierId);
  const claimed = await assignOne(req, organization, shipment, courierId);
  res.json({ shipment: await publicShipment(claimed, 'company') });
}));

router.post('/shipments/bulk-assign', writeLimit, wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner', 'dispatcher']);
  const courierId = await assertCourierOfCompany(organization._id, req.body && req.body.courierId);
  const ids = Array.isArray(req.body && req.body.shipmentIds) ? req.body.shipmentIds.slice(0, 200) : [];
  if (!ids.length) throw new DomainError(400, 'shipmentIds requis.');
  const results = [];
  for (const id of ids) {
    try {
      const shipment = await Shipment.findOne({ _id: v.objectId(id, 'Expédition'), companyOrgId: organization._id });
      if (!shipment) throw new DomainError(404, 'Introuvable.');
      const claimed = await assignOne(req, organization, shipment, courierId);
      results.push({ id: String(claimed._id), ok: true, status: claimed.status });
    } catch (err) {
      results.push({ id: String(id), ok: false, error: err.message });
    }
  }
  res.json({ results, assigned: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length });
}));

/**
 * Courier/company status: out_for_delivery | delivered | refused | returned.
 * Seller confirms returned_to_seller separately (stock restore once).
 */
router.post('/shipments/:id/status', writeLimit, wrap(async (req, res) => {
  const next = v.str(req.body && req.body.status, { field: 'Statut', required: true, max: 40 });
  const shipment = await findVisibleShipment(req, req.params.id);
  const route = `POST /shipments/${shipment._id}/status:${next}`;
  const actorOrgId = viewerType(req, shipment) === 'seller' ? shipment.sellerOrgId : shipment.companyOrgId;
  if (await replayIfAny(req, res, actorOrgId, route)) return;

  const company = resolveOrg(req, 'company');
  const isCompanySide = company && String(company.organization._id) === String(shipment.companyOrgId);
  const isCourier = isCompanySide && company.membership.role === 'livreur';
  const isDispatcher = isCompanySide && ['owner', 'dispatcher'].includes(company.membership.role);

  if (next === 'returned_to_seller') {
    // Seller confirms physical receipt: stock restored exactly once.
    const { organization: sellerOrg } = sellerCtx(req, ['owner', 'member']);
    if (String(sellerOrg._id) !== String(shipment.sellerOrgId)) throw new DomainError(404, 'Expédition introuvable.');
    assertShipmentTransition(shipment.status, next);
    const claimed = await claimShipment(shipment, shipment.status,
      { status: next }, 'Retour reçu par le vendeur', req.user.id);
    const order = await Order.findById(claimed.orderId);
    if (order && order.status === 'refusee') {
      await applyStockPlan(order.sellerId, stockPlan(order, 'refusee', 'retour_recue'),
        { order, to: 'retour_recue', actorId: req.user.id });
      await Order.updateOne({ _id: order._id, status: 'refusee' }, {
        $set: { status: 'retour_recue', activeShipmentId: null },
        $push: { events: { by: req.user.id, kind: 'status', label: 'Retour reçue — stock restauré (via société)' } },
      });
    }
    await audit({
      orgId: claimed.companyOrgId, actorId: req.user.id, action: 'shipment.returned_to_seller',
      entity: 'Shipment', entityId: claimed._id, fromStatus: 'returned', toStatus: next,
    });
    return sendIdempotent(req, res, actorOrgId, route, 200,
      { shipment: await publicShipment(claimed, 'seller') });
  }

  if (!isCompanySide) throw new DomainError(403, 'Action réservée à la société / son livreur.');
  if (isCourier && String(shipment.assignedCourierId) !== req.user.id) {
    throw new DomainError(403, 'Ce colis est assigné à un autre livreur.');
  }
  if (!['out_for_delivery', 'delivered', 'refused', 'returned'].includes(next)) {
    throw new DomainError(400, `Statut non autorisé ici: ${next}`);
  }
  if (next === 'returned' && !isDispatcher && !isCourier) throw new DomainError(403, 'Rôle insuffisant.');
  if (shipment.status === next) {
    // Self-healing retry: re-post ledger idempotently, then 409.
    if (next === 'delivered') await ledger.postShipmentDelivery(shipment, req.user.id);
  }
  assertShipmentTransition(shipment.status, next);

  const set = { status: next };
  if (next === 'delivered') {
    set.cashCollected = v.num(req.body && req.body.cashCollected, { field: 'Cash collecté', required: true, max: 10000000 });
    set.deliveredAt = new Date();
  }
  if (next === 'refused') {
    const reason = v.str(req.body && req.body.refusalReason, { field: 'Raison du refus', required: true, max: 60 });
    set.refusalReason = reason;
  }
  const from = shipment.status;
  const claimed = await claimShipment(shipment, from, set,
    SHIPMENT_LABELS[next] + (next === 'delivered' ? ` — cash ${set.cashCollected} MAD` : ''), req.user.id);

  // Sync seller order + money records (idempotent).
  if (next === 'out_for_delivery') {
    await Order.updateOne({ _id: claimed.orderId, status: 'preparee' }, {
      $set: { status: 'en_livraison' },
      $push: { events: { by: req.user.id, kind: 'status', label: 'En livraison (société partenaire)' } },
    });
    await ledger.postShipmentExpected(claimed, req.user.id);
  }
  if (next === 'delivered') {
    await Order.updateOne({ _id: claimed.orderId }, {
      $set: {
        status: 'livree', cashReceived: claimed.cashCollected,
        commission: claimed.feeSnapshot.totalFee, deliveredAt: claimed.deliveredAt,
        activeShipmentId: null,
      },
      $push: { events: { by: req.user.id, kind: 'status', label: `Livrée via société — cash reçu ${claimed.cashCollected} MAD` } },
    });
    await ledger.postShipmentDelivery(claimed, req.user.id);
  }
  if (next === 'refused') {
    const orderReason = REFUSAL_REASONS.includes(claimed.refusalReason) ? claimed.refusalReason : 'autre';
    await Order.updateOne({ _id: claimed.orderId }, {
      $set: { status: 'refusee', refusalReason: orderReason, refusedAt: new Date() },
      $push: { events: { by: req.user.id, kind: 'status', label: `Refusée via société — ${claimed.refusalReason}` } },
    });
    await ledger.postShipmentRefusal(claimed, req.user.id);
  }
  await audit({
    orgId: claimed.companyOrgId, actorId: req.user.id, action: `shipment.${next}`,
    entity: 'Shipment', entityId: claimed._id, fromStatus: from, toStatus: next,
  });
  return sendIdempotent(req, res, actorOrgId, route, 200,
    { shipment: await publicShipment(claimed, 'company') });
}));

/** Delivery attempt with failure reason + reschedule (parcel stays out). */
router.post('/shipments/:id/attempt', writeLimit, wrap(async (req, res) => {
  const shipment = await findVisibleShipment(req, req.params.id);
  const company = resolveOrg(req, 'company');
  if (!company || String(company.organization._id) !== String(shipment.companyOrgId)) {
    throw new DomainError(403, 'Action réservée à la société / son livreur.');
  }
  if (company.membership.role === 'livreur' && String(shipment.assignedCourierId) !== req.user.id) {
    throw new DomainError(403, 'Ce colis est assigné à un autre livreur.');
  }
  if (shipment.status !== 'out_for_delivery') {
    throw new DomainError(400, 'Tentative seulement en livraison.');
  }
  const reason = ATTEMPT_REASONS.includes(req.body && req.body.reason) ? req.body.reason : null;
  if (!reason) throw new DomainError(400, 'Raison requise: ' + ATTEMPT_REASONS.join(', '));
  let rescheduleDate = null;
  if (req.body && req.body.rescheduleDate) {
    rescheduleDate = new Date(req.body.rescheduleDate);
    if (Number.isNaN(rescheduleDate.getTime())) throw new DomainError(400, 'Date de report invalide.');
  }
  const updated = await Shipment.findOneAndUpdate(
    { _id: shipment._id, status: 'out_for_delivery' },
    {
      $push: {
        attempts: { by: req.user.id, reason, note: v.str(req.body.note, { field: 'Note', max: 300 }), rescheduleDate },
        history: { by: req.user.id, from: 'out_for_delivery', to: 'out_for_delivery', label: `Tentative — ${reason}` },
      },
    },
    { new: true }
  );
  if (!updated) throw new DomainError(409, 'L\'expédition vient de changer, recharge.');
  await audit({
    orgId: shipment.companyOrgId, actorId: req.user.id, action: 'shipment.attempt',
    entity: 'Shipment', entityId: shipment._id, meta: { reason },
  });
  res.json({ shipment: await publicShipment(updated, 'company') });
}));

/* ---------------- Company finance ---------------- */

router.get('/company/finance/balances', wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner', 'dispatcher']);
  const balances = await ledger.companyBalances(organization._id);
  const sellerIds = balances.bySeller.map((b) => b.sellerId);
  const sellers = await User.find({ _id: { $in: sellerIds } }).select('name').lean();
  const names = new Map(sellers.map((s) => [String(s._id), s.name]));
  const courierIds = balances.byCourier.map((c) => c.courierId);
  const couriers = await User.find({ _id: { $in: courierIds } }).select('name').lean();
  const courierNames = new Map(couriers.map((c) => [String(c._id), c.name]));
  res.json({
    balances: {
      ...balances,
      bySeller: balances.bySeller.map((b) => ({ ...b, sellerName: names.get(b.sellerId) || '' })),
      byCourier: balances.byCourier.map((c) => ({ ...c, courierName: courierNames.get(c.courierId) || '' })),
    },
  });
}));

router.get('/company/finance/ledger', wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner', 'dispatcher']);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const entries = await LedgerEntry.find({ companyOrgId: organization._id })
    .sort({ createdAt: -1 }).limit(limit);
  res.json({ entries });
}));

/** Courier reports cash handover to company (report alone moves nothing). */
router.post('/company/finance/handovers', writeLimit, wrap(async (req, res) => {
  const { organization, membership } = companyCtx(req);
  const amount = v.num(req.body && req.body.amount, { field: 'Montant remis', required: true, max: 10000000 });
  let courierId = req.user.id;
  if (membership.role !== 'livreur') {
    courierId = await assertCourierOfCompany(organization._id, req.body && req.body.courierId);
  } else if (req.body && req.body.courierId && String(req.body.courierId) !== req.user.id) {
    throw new DomainError(403, 'Un livreur ne peut rapporter que son propre cash.');
  }
  const route = 'POST /company/finance/handovers';
  if (await replayIfAny(req, res, organization._id, route)) return;
  const handover = await Handover.create({
    sellerId: null, orgId: organization._id, context: 'company',
    companyOrgId: organization._id, livreurId: courierId,
    amountReported: amount, reportedBy: req.user.id,
    note: v.str(req.body && req.body.note, { field: 'Note', max: 300 }),
  });
  await ledger.postEntry({
    sellerId: null, orgId: organization._id, companyOrgId: organization._id,
    counterpartyOrgId: organization._id, livreurId: courierId,
    type: 'cash_handover', amount,
    idempotencyKey: `company-handover:${handover._id}:reported`,
    createdBy: req.user.id,
    note: 'Cash rapporté par le livreur société (à confirmer par la société)',
    meta: { handoverId: String(handover._id), state: 'reported', context: 'company' },
  });
  await audit({ orgId: organization._id, actorId: req.user.id, action: 'finance.handover_report', entity: 'Handover', entityId: handover._id });
  return sendIdempotent(req, res, organization._id, route, 201, { handover });
}));

router.get('/company/finance/handovers', wrap(async (req, res) => {
  const { organization, membership } = companyCtx(req);
  const filter = { companyOrgId: organization._id, context: 'company' };
  if (membership.role === 'livreur') filter.livreurId = req.user.id;
  const handovers = await Handover.find(filter).sort({ createdAt: -1 }).limit(200);
  res.json({ handovers });
}));

/** Owner confirms courier handover. Dispatcher/courier can never confirm. */
router.post('/company/finance/handovers/:id/confirm', writeLimit, wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner']);
  const amount = v.num(req.body && req.body.amount, { field: 'Montant confirmé', required: true, max: 10000000 });
  const handover = await Handover.findOneAndUpdate(
    { _id: v.objectId(req.params.id, 'Remise'), companyOrgId: organization._id, context: 'company', status: 'reported' },
    { $set: { amountConfirmed: amount, status: 'confirmed', confirmedBy: req.user.id, confirmedAt: new Date() } },
    { new: true }
  );
  if (!handover) {
    const exists = await Handover.exists({ _id: req.params.id, companyOrgId: organization._id });
    if (!exists) throw new DomainError(404, 'Remise introuvable.');
    throw new DomainError(409, 'Cette remise est déjà confirmée.');
  }
  if (String(handover.reportedBy) === req.user.id && String(handover.livreurId) === req.user.id) {
    throw new DomainError(403, 'On ne confirme jamais sa propre remise.');
  }
  const diff = round2(amount - handover.amountReported);
  if (diff !== 0) {
    await Handover.updateOne({ _id: handover._id }, { $set: { status: 'discrepancy' } });
    handover.status = 'discrepancy';
  }
  await ledger.postEntry({
    sellerId: null, orgId: organization._id, companyOrgId: organization._id,
    counterpartyOrgId: organization._id, livreurId: handover.livreurId,
    type: 'courier_handover', amount,
    idempotencyKey: `company-handover:${handover._id}:confirmed`,
    createdBy: req.user.id,
    note: 'Cash confirmé reçu par la société (remise physique, enregistrement seulement)',
    meta: { handoverId: String(handover._id), reported: handover.amountReported },
  });
  if (diff !== 0) {
    await ledger.postEntry({
      sellerId: null, orgId: organization._id, companyOrgId: organization._id,
      livreurId: handover.livreurId, type: 'discrepancy', amount: diff,
      idempotencyKey: `company-handover:${handover._id}:discrepancy`,
      createdBy: req.user.id,
      note: `Écart de remise livreur: rapporté ${handover.amountReported} MAD, confirmé ${amount} MAD`,
      meta: { handoverId: String(handover._id), reported: handover.amountReported, confirmed: amount },
    });
  }
  await audit({ orgId: organization._id, actorId: req.user.id, action: 'finance.handover_confirm', entity: 'Handover', entityId: handover._id, meta: { discrepancy: diff } });
  res.json({ handover, discrepancy: diff });
}));

/** Company reports a settlement to a partner seller (record-only). */
router.post('/company/finance/settlements', writeLimit, wrap(async (req, res) => {
  const { organization } = companyCtx(req, ['owner']);
  const partnership = await Partnership.findById(v.objectId(req.body && req.body.partnershipId, 'Partenariat'));
  if (!partnership || String(partnership.companyOrgId) !== String(organization._id)) {
    throw new DomainError(404, 'Partenariat introuvable.');
  }
  const amount = v.num(req.body && req.body.amount, { field: 'Montant du règlement', required: true, max: 10000000 });
  const route = 'POST /company/finance/settlements';
  if (await replayIfAny(req, res, organization._id, route)) return;
  const settlement = await CompanySettlement.create({
    partnershipId: partnership._id, sellerOrgId: partnership.sellerOrgId,
    companyOrgId: organization._id, sellerId: partnership.sellerId,
    amountReported: amount, reportedBy: req.user.id,
    note: v.str(req.body && req.body.note, { field: 'Note', max: 300 }),
  });
  await audit({ orgId: organization._id, actorId: req.user.id, action: 'finance.settlement_report', entity: 'CompanySettlement', entityId: settlement._id });
  return sendIdempotent(req, res, organization._id, route, 201, { settlement });
}));

router.get('/finance/company-settlements', wrap(async (req, res) => {
  const seller = resolveOrg(req, 'seller');
  const company = resolveOrg(req, 'company');
  const filters = [];
  if (seller) filters.push({ sellerOrgId: seller.organization._id });
  if (company && company.membership.role !== 'livreur') filters.push({ companyOrgId: company.organization._id });
  if (!filters.length) throw new DomainError(403, 'Aucune organisation.');
  const settlements = await CompanySettlement.find({ $or: filters }).sort({ createdAt: -1 }).limit(200);
  res.json({ settlements });
}));

/** Seller confirms settlement received (outside Wassel); mismatch = discrepancy. */
router.post('/finance/company-settlements/:id/confirm', writeLimit, wrap(async (req, res) => {
  const { organization: sellerOrg } = sellerCtx(req, ['owner']);
  const amount = v.num(req.body && req.body.amount, { field: 'Montant confirmé', required: true, max: 10000000 });
  const settlement = await CompanySettlement.findOneAndUpdate(
    { _id: v.objectId(req.params.id, 'Règlement'), sellerOrgId: sellerOrg._id, status: 'reported' },
    { $set: { amountConfirmed: amount, status: 'confirmed', confirmedBy: req.user.id, confirmedAt: new Date() } },
    { new: true }
  );
  if (!settlement) {
    const exists = await CompanySettlement.exists({ _id: req.params.id, sellerOrgId: sellerOrg._id });
    if (!exists) throw new DomainError(404, 'Règlement introuvable.');
    throw new DomainError(409, 'Ce règlement est déjà confirmé.');
  }
  const diff = round2(amount - settlement.amountReported);
  if (diff !== 0) {
    await CompanySettlement.updateOne({ _id: settlement._id }, { $set: { status: 'discrepancy' } });
    settlement.status = 'discrepancy';
  }
  await ledger.postEntry({
    sellerId: settlement.sellerId, orgId: settlement.sellerOrgId,
    counterpartyOrgId: settlement.companyOrgId, companyOrgId: settlement.companyOrgId,
    partnershipId: settlement.partnershipId,
    type: 'company_settlement', amount,
    idempotencyKey: `company-settlement:${settlement._id}:confirmed`,
    createdBy: req.user.id,
    note: 'Règlement société confirmé reçu par le vendeur (argent reçu hors Wassel)',
    meta: { settlementId: String(settlement._id), reported: settlement.amountReported },
  });
  if (diff !== 0) {
    await ledger.postEntry({
      sellerId: settlement.sellerId, orgId: settlement.sellerOrgId,
      counterpartyOrgId: settlement.companyOrgId, companyOrgId: settlement.companyOrgId,
      partnershipId: settlement.partnershipId,
      type: 'discrepancy', amount: diff,
      idempotencyKey: `company-settlement:${settlement._id}:discrepancy`,
      createdBy: req.user.id,
      note: `Écart règlement société: rapporté ${settlement.amountReported} MAD, confirmé ${amount} MAD`,
      meta: { settlementId: String(settlement._id), reported: settlement.amountReported, confirmed: amount },
    });
  }
  await audit({ orgId: settlement.companyOrgId, actorId: req.user.id, action: 'finance.settlement_confirm', entity: 'CompanySettlement', entityId: settlement._id, meta: { discrepancy: diff } });
  res.json({ settlement, discrepancy: diff });
}));

/* ---------------- Disputes ---------------- */

router.post('/disputes', writeLimit, wrap(async (req, res) => {
  const b = req.body || {};
  const partnership = await findMyPartnership(req, b.partnershipId);
  const myOrg = (req.memberships || []).find((m) =>
    String(m.organization._id) === String(partnership.sellerOrgId)
    || String(m.organization._id) === String(partnership.companyOrgId));
  if (!myOrg || myOrg.membership.role === 'livreur') throw new DomainError(403, 'Rôle insuffisant.');
  let shipmentId = null;
  if (b.shipmentId) {
    const shipment = await Shipment.findOne({ _id: v.objectId(b.shipmentId, 'Expédition'), partnershipId: partnership._id });
    if (!shipment) throw new DomainError(404, 'Expédition introuvable dans ce partenariat.');
    shipmentId = shipment._id;
  }
  let settlementId = null;
  if (b.settlementId) {
    const settlement = await CompanySettlement.findOne({ _id: v.objectId(b.settlementId, 'Règlement'), partnershipId: partnership._id });
    if (!settlement) throw new DomainError(404, 'Règlement introuvable dans ce partenariat.');
    settlementId = settlement._id;
  }
  const dispute = await Dispute.create({
    partnershipId: partnership._id, sellerOrgId: partnership.sellerOrgId,
    companyOrgId: partnership.companyOrgId, shipmentId, settlementId,
    raisedByOrgId: myOrg.organization._id, raisedBy: req.user.id,
    reason: v.str(b.reason, { field: 'Raison', required: true, max: 500 }),
    amount: b.amount === undefined || b.amount === null ? null
      : v.num(b.amount, { field: 'Montant contesté', min: -10000000, max: 10000000, required: true }),
  });
  await audit({ orgId: partnership.companyOrgId, actorId: req.user.id, action: 'dispute.raise', entity: 'Dispute', entityId: dispute._id });
  res.status(201).json({ dispute });
}));

router.get('/disputes', wrap(async (req, res) => {
  const orgIds = (req.memberships || [])
    .filter((m) => m.membership.role !== 'livreur')
    .map((m) => m.organization._id);
  if (!orgIds.length) throw new DomainError(403, 'Aucune organisation.');
  const disputes = await Dispute.find({
    $or: [{ sellerOrgId: { $in: orgIds } }, { companyOrgId: { $in: orgIds } }],
  }).sort({ createdAt: -1 }).limit(200);
  res.json({ disputes });
}));

/** Resolve with optional compensating correction entry (reason required). */
router.post('/disputes/:id/resolve', writeLimit, wrap(async (req, res) => {
  const dispute = await Dispute.findById(v.objectId(req.params.id, 'Litige'));
  if (!dispute) throw new DomainError(404, 'Litige introuvable.');
  const mine = (req.memberships || []).some((m) =>
    m.membership.role === 'owner'
    && (String(m.organization._id) === String(dispute.sellerOrgId)
      || String(m.organization._id) === String(dispute.companyOrgId)));
  if (!mine) throw new DomainError(404, 'Litige introuvable.');
  if (dispute.status !== 'open') throw new DomainError(409, 'Litige déjà résolu.');
  const note = v.str(req.body && req.body.resolutionNote, { field: 'Note de résolution', required: true, max: 500 });
  const correctionAmount = req.body && req.body.correctionAmount !== undefined && req.body.correctionAmount !== null
    ? v.num(req.body.correctionAmount, { field: 'Montant de correction', min: -10000000, max: 10000000, required: true })
    : 0;
  let correctionEntryId = null;
  if (correctionAmount) {
    const partnership = await Partnership.findById(dispute.partnershipId);
    const { entry } = await ledger.postEntry({
      sellerId: partnership.sellerId, orgId: dispute.sellerOrgId,
      counterpartyOrgId: dispute.companyOrgId, companyOrgId: dispute.companyOrgId,
      partnershipId: dispute.partnershipId, shipmentId: dispute.shipmentId,
      type: 'correction', amount: correctionAmount,
      idempotencyKey: `dispute:${dispute._id}:correction`,
      createdBy: req.user.id, note: `Correction litige: ${note}`,
      meta: { appliesTo: 'seller_due', disputeId: String(dispute._id) },
    });
    correctionEntryId = entry._id;
  }
  const updated = await Dispute.findOneAndUpdate(
    { _id: dispute._id, status: 'open' },
    {
      $set: {
        status: 'resolved', resolutionNote: note, correctionEntryId,
        resolvedBy: req.user.id, resolvedAt: new Date(),
      },
    },
    { new: true }
  );
  if (!updated) throw new DomainError(409, 'Litige déjà résolu.');
  await audit({ orgId: dispute.companyOrgId, actorId: req.user.id, action: 'dispute.resolve', entity: 'Dispute', entityId: dispute._id, meta: { correctionAmount } });
  res.json({ dispute: updated });
}));

/* ---------------- Audit ---------------- */

router.get('/audit', wrap(async (req, res) => {
  const orgIds = (req.memberships || [])
    .filter((m) => ['owner', 'dispatcher'].includes(m.membership.role))
    .map((m) => m.organization._id);
  if (!orgIds.length) throw new DomainError(403, 'Réservé aux propriétaires/dispatchers.');
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const entries = await AuditLog.find({ orgId: { $in: orgIds } })
    .sort({ createdAt: -1 }).limit(limit);
  res.json({ audit: entries });
}));

module.exports = router;
