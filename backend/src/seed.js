'use strict';
/**
 * Demo seed: 1 vendeur + 1 livreur + 5 produits + 5 commandes (statuts variés).
 * Usage: npm run seed          (skips if demo vendeur already exists)
 *        npm run seed -- --force   (deletes demo data and recreates it)
 * Demo password from SEED_PASSWORD (.env), default demo1234 — local demo only.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const {
  User, Product, Order, Settings, CashConfirmation, Counter,
  Organization, Membership, LedgerEntry, Handover, StockMovement,
  Partnership, Shipment, CompanySettlement, Dispute,
} = require('./models');
const { ensureOrgForUser, createCompanyOrg, ensureMembership } = require('./services/org');
const { feeSnapshotFor } = require('./services/audit');
const ledger = require('./services/ledger');
const { connectDb } = require('./config/db');

const VENDEUR_EMAIL = process.env.SEED_VENDEUR_EMAIL || 'demo@wassel.ma';
const LIVREUR_EMAIL = process.env.SEED_LIVREUR_EMAIL || 'livreur@wassel.ma';
const COMPANY_EMAIL = process.env.SEED_COMPANY_EMAIL || 'societe@wassel.ma';
const COURIER_EMAIL = process.env.SEED_COURIER_EMAIL || 'livreur-societe@wassel.ma';
const PASSWORD = process.env.SEED_PASSWORD || 'demo1234';

async function main() {
  // Demo accounts must never land in a real deployment by accident (audit S8).
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== '1') {
    console.error('[seed] Refusé en production. Mets ALLOW_DEMO_SEED=1 et un SEED_PASSWORD fort si tu sais ce que tu fais.');
    process.exit(1);
  }
  if (process.env.NODE_ENV === 'production' && (!process.env.SEED_PASSWORD || process.env.SEED_PASSWORD.length < 12)) {
    console.error('[seed] SEED_PASSWORD fort (12+ caractères) requis en production.');
    process.exit(1);
  }
  await connectDb(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/wassel_cod');
  const force = process.argv.includes('--force');
  let vendeur = await User.findOne({ email: VENDEUR_EMAIL });
  if (vendeur && !force) {
    console.log('[seed] Démo déjà présente, rien à faire. (--force pour recréer)');
    return mongoose.disconnect();
  }
  if (vendeur && force) {
    await Order.deleteMany({ sellerId: vendeur._id });
    await Product.deleteMany({ sellerId: vendeur._id });
    await Settings.deleteMany({ sellerId: vendeur._id });
    await CashConfirmation.deleteMany({ sellerId: vendeur._id });
    await LedgerEntry.collection.deleteMany({ sellerId: vendeur._id }); // demo reset only; API has no delete path
    await Handover.deleteMany({ sellerId: vendeur._id });
    await StockMovement.deleteMany({ sellerId: vendeur._id });
    const oldOrg = await Organization.findOne({ ownerId: vendeur._id, type: 'seller' });
    if (oldOrg) {
      await Membership.deleteMany({ orgId: oldOrg._id });
      await Organization.deleteOne({ _id: oldOrg._id });
    }
    const oldCompanyOwner = await User.findOne({ email: COMPANY_EMAIL });
    if (oldCompanyOwner) {
      const oldCompanyOrg = await Organization.findOne({ ownerId: oldCompanyOwner._id, type: 'company' });
      if (oldCompanyOrg) {
        await Shipment.deleteMany({ companyOrgId: oldCompanyOrg._id });
        await Partnership.deleteMany({ companyOrgId: oldCompanyOrg._id });
        await CompanySettlement.deleteMany({ companyOrgId: oldCompanyOrg._id });
        await Dispute.deleteMany({ companyOrgId: oldCompanyOrg._id });
        await Handover.deleteMany({ companyOrgId: oldCompanyOrg._id });
        await LedgerEntry.collection.deleteMany({ companyOrgId: oldCompanyOrg._id });
        await Membership.deleteMany({ orgId: oldCompanyOrg._id });
        await Organization.deleteOne({ _id: oldCompanyOrg._id });
      }
      await User.deleteMany({ email: { $in: [COMPANY_EMAIL, COURIER_EMAIL] } });
    }
    await Counter.deleteMany({ key: new RegExp(`^${vendeur._id}:`) });
    await User.deleteMany({ sellerId: vendeur._id });
    await User.deleteOne({ _id: vendeur._id });
    console.log('[seed] Ancienne démo supprimée.');
  }

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  vendeur = await User.create({
    name: 'Démo Vendeur', email: VENDEUR_EMAIL, phone: '0600000000',
    role: 'vendeur', passwordHash,
  });
  const livreur = await User.create({
    name: 'Démo Livreur', email: LIVREUR_EMAIL, phone: '0600000099',
    role: 'livreur', sellerId: vendeur._id, commissionPerDelivery: 20, passwordHash,
  });
  await Settings.create({
    sellerId: vendeur._id, shopName: 'Wassel Démo', shopPhone: '0600000000',
    commissionPerDelivery: 20, adCostPerOrder: 30, returnFee: 25, codFeePercent: 0,
    lowStockThreshold: 5,
    cityFees: [
      { city: 'Nador', fee: 20 }, { city: 'Oujda', fee: 20 },
      { city: 'Berkane', fee: 20 }, { city: 'Casablanca', fee: 29 },
    ],
  });

  await ensureOrgForUser(vendeur);
  await ensureOrgForUser(livreur);

  const demoProducts = [
    ['Démo — Chaussures Running', '42 · Noir', 249, 120, 14],
    ['Démo — Sac bandoulière', 'Marron', 179, 80, 8],
    ['Démo — Montre connectée', 'Noir', 199, 90, 20],
    ["Démo — Huile d'argan", '100 ml', 89, 35, 30],
    ['Démo — Ensemble sport', 'L · Gris', 229, 110, 10],
  ];
  const products = [];
  for (const [i, [name, variant, price, costPrice, stock]] of demoProducts.entries()) {
    products.push(await Product.create({
      sellerId: vendeur._id, name, variant, price, costPrice, stock,
      barcode: `PRD-${String(i + 1).padStart(6, '0')}`,
    }));
  }
  await Counter.create({ key: `${vendeur._id}:product`, seq: 5 });

  const year = new Date().getFullYear();
  const demoOrders = [
    // client, phone, city, address, source, productIdx, qty, fee, finalStatus, cash
    ['Démo — Yassine B.', '0600000001', 'Nador', 'Quartier centre', 'près du marché', 'whatsapp', 0, 1, 20, 'en_livraison', null],
    ['Démo — Sara M.', '0600000002', 'Oujda', 'Boulevard Mohammed V', '', 'instagram', 1, 1, 20, 'confirmee', null],
    ['Démo — Omar K.', '0600000003', 'Casablanca', 'Maârif, rue de la Liberté', '', 'site_web', 2, 1, 29, 'nouvelle', null],
    ['Démo — Khadija R.', '0600000004', 'Berkane', 'Quartier Al Qods', '', 'facebook', 3, 2, 20, 'preparee', null],
    ['Démo — Mehdi A.', '0600000005', 'Nador', 'Avenue Hassan II', '', 'whatsapp', 4, 1, 20, 'livree', 249],
  ];
  const path = ['nouvelle', 'confirmee', 'preparee', 'en_livraison', 'livree'];
  const labels = { nouvelle: 'Commande créée — Nouvelle', confirmee: 'Confirmée', preparee: 'Préparée — colis prêt, stock retiré', en_livraison: 'En livraison', livree: 'Livrée' };

  for (const [i, [name, phone, city, address, landmark, source, pIdx, qty, fee, finalStatus, cash]] of demoOrders.entries()) {
    const p = products[pIdx];
    const steps = path.slice(0, path.indexOf(finalStatus) + 1);
    // Mirror stock effects: reserve at confirmee, out at preparee.
    if (steps.includes('preparee')) { p.stock -= qty; }
    else if (steps.includes('confirmee')) { p.reserved += qty; }
    await p.save();
    const createdOrder = await Order.create({
      sellerId: vendeur._id,
      livreurId: ['en_livraison', 'livree'].includes(finalStatus) ? livreur._id : null,
      number: `WSL-${year}-${String(i + 1).padStart(6, '0')}`,
      client: { name, phone, city, address, landmark },
      source,
      items: [{ productId: p._id, name: p.name, variant: p.variant, qty, unitPrice: p.price, unitCost: p.costPrice }],
      deliveryFee: fee,
      total: p.price * qty + fee,
      status: finalStatus,
      cashReceived: cash,
      commission: finalStatus === 'livree' ? 20 : null,
      deliveredAt: finalStatus === 'livree' ? new Date() : null,
      carrier: 'Livreur propre',
      risk: { score: 0, level: 'faible', reasons: [] },
      events: steps.map((s) => ({
        by: vendeur._id, kind: 'status',
        label: s === 'livree' ? `Livrée — cash reçu ${cash} MAD` : labels[s],
      })),
    });
  }
  await Counter.create({ key: `${vendeur._id}:order`, seq: 5 });
  // Demo ledger + stock history so Finance/History screens have real entries.
  for (const p of products) {
    await ledger.postStockMovement({
      sellerId: vendeur._id, productId: p._id, type: 'create', qty: p.stock,
      stockDelta: p.stock, reservedDelta: 0, stockAfter: p.stock, reservedAfter: p.reserved,
      idempotencyKey: `product:${p._id}:create`, createdBy: vendeur._id,
      note: 'Stock initial (démo)',
    });
  }
  const deliveredDemo = await Order.findOne({ sellerId: vendeur._id, status: 'livree' });
  if (deliveredDemo) await ledger.postDelivery(deliveredDemo, vendeur._id);

  // Phase 2 demo: delivery company + courier + active partnership + 1 shipment
  // waiting for acceptance (fake data only, same seed guards as above).
  const companyOwner = await User.create({
    name: 'Démo Société', email: COMPANY_EMAIL, phone: '0600000010',
    role: 'company', passwordHash,
  });
  const companyOrg = await createCompanyOrg(companyOwner, {
    name: 'Démo Livraison Nador', phone: '0600000010', city: 'Nador',
    zones: ['Nador', 'Berkane', 'Oujda'],
    fees: { deliveryFeeDefault: 20, returnFee: 10, codFeePercent: 0, cityFees: [{ city: 'Casablanca', fee: 35 }] },
  });
  const courier = await User.create({
    name: 'Démo Livreur Société', email: COURIER_EMAIL, phone: '0600000011',
    role: 'livreur', sellerId: null, commissionPerDelivery: 20, passwordHash,
  });
  await ensureMembership(courier._id, companyOrg._id, 'livreur');
  const sellerOrg = await Organization.findOne({ ownerId: vendeur._id, type: 'seller' });
  const partnership = await Partnership.create({
    sellerOrgId: sellerOrg._id, companyOrgId: companyOrg._id, sellerId: vendeur._id,
    status: 'active', invitedByOrgId: sellerOrg._id,
    feeAgreement: companyOrg.fees,
  });
  const preparedDemo = await Order.findOne({ sellerId: vendeur._id, status: 'preparee' });
  if (preparedDemo) {
    const shipment = await Shipment.create({
      orderId: preparedDemo._id, sellerId: vendeur._id,
      sellerOrgId: sellerOrg._id, companyOrgId: companyOrg._id,
      partnershipId: partnership._id, code: preparedDemo.number,
      status: 'dispatched', codAmount: preparedDemo.total, city: preparedDemo.client.city,
      feeSnapshot: feeSnapshotFor(partnership.feeAgreement, preparedDemo.client.city, preparedDemo.total),
      history: [{ by: vendeur._id, from: '', to: 'dispatched', label: 'Envoyé à la société partenaire (démo)' }],
    });
    await Order.updateOne({ _id: preparedDemo._id },
      { $set: { activeShipmentId: shipment._id, companyOrgId: companyOrg._id } });
  }

  console.log('[seed] Démo créée (mot de passe = SEED_PASSWORD de ton .env, non affiché):');
  console.log(`  Vendeur: ${VENDEUR_EMAIL}`);
  console.log(`  Livreur: ${LIVREUR_EMAIL}`);
  console.log(`  Société: ${COMPANY_EMAIL} (code ${companyOrg.code})`);
  console.log(`  Livreur société: ${COURIER_EMAIL}`);
  console.log('  5 produits PRD-000001..5, 5 commandes WSL-…-000001..5 (dont 1 livrée 249 MAD)');
  await mongoose.disconnect();
}

main().catch((err) => { console.error('[seed]', err); process.exit(1); });
