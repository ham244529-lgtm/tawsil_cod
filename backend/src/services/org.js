'use strict';
/**
 * Organizations + memberships (Phase 1 minimal, migration-safe).
 * Every vendeur owns one seller organization; his livreurs are members with
 * role 'livreur'. Enforcement still uses sellerId everywhere — the org is
 * the future tenant key for teams, company organizations and seller<->company
 * relationships (Phase 2), introduced now while migration is cheap.
 * ensure* functions are idempotent and race-safe (unique indexes + upsert),
 * so existing accounts are backfilled lazily on login / /auth/me.
 */
const { Organization, Membership, Settings } = require('../models');

async function ensureSellerOrg(sellerUser) {
  const settings = await Settings.findOne({ sellerId: sellerUser._id }).select('shopName').lean();
  const name = (settings && settings.shopName) || sellerUser.name || 'Ma boutique';
  let org;
  try {
    org = await Organization.findOneAndUpdate(
      { ownerId: sellerUser._id, type: 'seller' },
      { $setOnInsert: { type: 'seller', name, ownerId: sellerUser._id, status: 'active' } },
      { new: true, upsert: true }
    );
  } catch (err) {
    if (err && err.code === 11000) {
      org = await Organization.findOne({ ownerId: sellerUser._id, type: 'seller' });
    } else throw err;
  }
  await ensureMembership(sellerUser._id, org._id, 'owner');
  return org;
}

async function ensureMembership(userId, orgId, role) {
  try {
    return await Membership.findOneAndUpdate(
      { userId, orgId },
      { $setOnInsert: { userId, orgId, role } },
      { new: true, upsert: true }
    );
  } catch (err) {
    if (err && err.code === 11000) return Membership.findOne({ userId, orgId });
    throw err;
  }
}

/** Org + membership for any user (vendeur = owner, livreur = member). */
async function ensureOrgForUser(user) {
  if (!user) return null;
  if (user.role === 'vendeur') {
    const org = await ensureSellerOrg(user);
    return { organization: org, membership: await Membership.findOne({ userId: user._id, orgId: org._id }) };
  }
  // Livreur: member of his vendeur's organization.
  const { User } = require('../models');
  const seller = await User.findById(user.sellerId).select('name role');
  if (!seller) return null;
  const org = await ensureSellerOrg(seller);
  const membership = await ensureMembership(user._id, org._id, 'livreur');
  return { organization: org, membership };
}

function publicOrg(org, membership) {
  if (!org) return null;
  return {
    id: String(org._id), type: org.type, name: org.name, status: org.status,
    membershipRole: membership ? membership.role : null,
  };
}

module.exports = { ensureSellerOrg, ensureMembership, ensureOrgForUser, publicOrg };
