'use strict';
/**
 * Organizations + memberships.
 * Phase 1: every vendeur owns one seller organization; enforcement used
 * sellerId. Phase 2: memberships become the enforcement key for company
 * operations (owner|dispatcher|member|livreur), while existing sellerId
 * enforcement is preserved untouched (no isolation regression).
 * A user may belong to a seller org AND a company org.
 */
const crypto = require('crypto');
const { Organization, Membership, Settings } = require('../models');
const { DomainError } = require('../utils/domain');

function newOrgCode(type) {
  const prefix = type === 'company' ? 'CMP' : 'SLR';
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function ensureOrgCode(org) {
  if (!org || org.code) return org;
  for (let i = 0; i < 5; i++) {
    try {
      const updated = await Organization.findOneAndUpdate(
        { _id: org._id, code: null }, { $set: { code: newOrgCode(org.type) } }, { new: true }
      );
      if (updated) return updated;
      return Organization.findById(org._id);
    } catch (err) {
      if (!err || err.code !== 11000) throw err;
    }
  }
  return org;
}

async function ensureSellerOrg(sellerUser) {
  const settings = await Settings.findOne({ sellerId: sellerUser._id }).select('shopName').lean();
  const name = (settings && settings.shopName) || sellerUser.name || 'Ma boutique';
  let org;
  try {
    org = await Organization.findOneAndUpdate(
      { ownerId: sellerUser._id, type: 'seller' },
      { $setOnInsert: { type: 'seller', name, ownerId: sellerUser._id, status: 'active', code: newOrgCode('seller') } },
      { new: true, upsert: true }
    );
  } catch (err) {
    if (err && err.code === 11000) {
      org = await Organization.findOne({ ownerId: sellerUser._id, type: 'seller' });
    } else throw err;
  }
  org = await ensureOrgCode(org);
  await ensureMembership(sellerUser._id, org._id, 'owner');
  return org;
}

async function createCompanyOrg(ownerUser, profile = {}) {
  let org = await Organization.findOne({ ownerId: ownerUser._id, type: 'company' });
  if (!org) {
    org = await Organization.create({
      type: 'company',
      name: profile.name || ownerUser.name,
      ownerId: ownerUser._id,
      status: 'active',
      code: newOrgCode('company'),
      phone: profile.phone || ownerUser.phone || '',
      city: profile.city || '',
      zones: profile.zones || [],
      ...(profile.fees ? { fees: profile.fees } : {}),
    });
  }
  org = await ensureOrgCode(org);
  await ensureMembership(ownerUser._id, org._id, 'owner');
  return org;
}

async function ensureMembership(userId, orgId, role) {
  try {
    return await Membership.findOneAndUpdate(
      { userId, orgId },
      { $setOnInsert: { userId, orgId, role, status: 'active' } },
      { new: true, upsert: true }
    );
  } catch (err) {
    if (err && err.code === 11000) return Membership.findOne({ userId, orgId });
    throw err;
  }
}

async function membershipsForUser(userId) {
  const memberships = await Membership.find({ userId, status: 'active' }).lean();
  if (!memberships.length) return [];
  const orgs = await Organization.find({ _id: { $in: memberships.map((m) => m.orgId) } }).lean();
  const byId = new Map(orgs.map((o) => [String(o._id), o]));
  return memberships
    .filter((m) => byId.has(String(m.orgId)))
    .map((m) => ({ membership: m, organization: byId.get(String(m.orgId)) }));
}

function publicOrg(org, membership) {
  if (!org) return null;
  return {
    id: String(org._id), type: org.type, name: org.name, status: org.status,
    code: org.code || null, phone: org.phone || '', city: org.city || '',
    zones: org.zones || [], fees: org.fees || null,
    membershipRole: membership ? membership.role : null,
  };
}

function publicMemberships(list) {
  return list.map(({ membership, organization }) => ({
    orgId: String(organization._id), type: organization.type, name: organization.name,
    code: organization.code || null, role: membership.role, status: membership.status,
  }));
}

async function ensureOrgForUser(user) {
  if (!user) return { organization: null, membership: null, memberships: [] };
  if (user.role === 'vendeur') await ensureSellerOrg(user);
  else if (user.role === 'company') {
    const owned = await Organization.findOne({ ownerId: user._id, type: 'company' });
    if (owned) { await ensureOrgCode(owned); await ensureMembership(user._id, owned._id, 'owner'); }
  } else if (user.role === 'livreur' && user.sellerId) {
    const { User } = require('../models');
    const seller = await User.findById(user.sellerId).select('name role');
    if (seller) {
      const org = await ensureSellerOrg(seller);
      await ensureMembership(user._id, org._id, 'livreur');
    }
  }
  const memberships = await membershipsForUser(user._id);
  const primary = memberships.find((m) => m.organization.type === (user.role === 'company' ? 'company' : 'seller'))
    || memberships[0] || null;
  return {
    organization: primary ? primary.organization : null,
    membership: primary ? primary.membership : null,
    memberships,
  };
}

/**
 * Resolve caller's membership in an org of given type. Scope ALWAYS comes
 * from the authenticated membership; a client orgId is only accepted if it
 * matches one of the caller's memberships (forged orgId -> 403).
 */
function resolveOrg(req, type, requestedOrgId) {
  const list = (req.memberships || []).filter((m) => m.organization.type === type);
  if (requestedOrgId) {
    const found = list.find((m) => String(m.organization._id) === String(requestedOrgId));
    if (!found) throw new DomainError(403, 'Organisation hors de ton périmètre.');
    return found;
  }
  return list.length ? list[0] : null;
}

function requireOrg(req, type, roles, requestedOrgId) {
  const found = resolveOrg(req, type, requestedOrgId);
  if (!found) {
    throw new DomainError(403, type === 'company'
      ? 'Réservé aux comptes société de livraison.'
      : 'Réservé aux comptes vendeur.');
  }
  if (roles && roles.length && !roles.includes(found.membership.role)) {
    throw new DomainError(403, 'Rôle insuffisant dans cette organisation: ' + roles.join(', '));
  }
  return found;
}

module.exports = {
  ensureSellerOrg, createCompanyOrg, ensureMembership, ensureOrgForUser,
  membershipsForUser, publicOrg, publicMemberships, resolveOrg, requireOrg, newOrgCode,
};
