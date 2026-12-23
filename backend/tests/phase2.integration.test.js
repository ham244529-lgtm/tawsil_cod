'use strict';
/**
 * Phase 2 integration tests against a REAL MongoDB: company org/staff,
 * partnerships, shipments, company finance on the ledger, disputes,
 * audit, idempotency, cross-tenant isolation. Money test: 269+249=518,
 * fees 40, seller due 478 through the company flow.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-phase2-0123456789';
process.env.NODE_ENV = 'test';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let mongod = null;
let skipReason = null;
let request; let mongoose; let models;

before(async () => {
  try {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    const fs = require('fs'); const os = require('os'); const path2 = require('path');
    fs.mkdirSync(path2.join(os.homedir(), '.cache'), { recursive: true });
    const dbPath = fs.mkdtempSync(path2.join(os.homedir(), '.cache', 'wassel-mongo-p2-'));
    mongod = await MongoMemoryServer.create({ instance: { dbPath } });
    mongod.__dbPath = dbPath;
    mongoose = require('mongoose');
    await mongoose.connect(mongod.getUri());
    models = require('../src/models');
    await mongoose.syncIndexes();
    request = require('supertest')(require('../src/app'));
  } catch (err) {
    skipReason = `MongoDB unavailable in this environment: ${err.message}`;
    console.error('[phase2] SKIPPED:', skipReason);
  }
});

after(async () => {
  if (mongoose) await mongoose.disconnect().catch(() => {});
  if (mongod) await mongod.stop().catch(() => {});
  if (mongod && mongod.__dbPath) {
    require('fs').rmSync(mongod.__dbPath, { recursive: true, force: true });
  }
});

function it(name, fn) {
  test(name, async (t) => {
    if (skipReason) return t.skip(skipReason);
    return fn(t);
  });
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });
let seller; let sellerB; let company; let companyY; let dispatcher; let courier; let courier2;
let partnership; let product; let order269; let order249; let shipment1; let shipment2;

async function registerSeller(email, name) {
  const r = await request.post('/api/auth/register')
    .send({ name, email, password: 'password-123', shopName: `${name} Shop` });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
async function registerCompany(email, name) {
  const r = await request.post('/api/auth/register').send({
    accountType: 'company', name: `${name} Owner`, email, password: 'password-123',
    companyName: name, city: 'Nador', zones: ['Nador', 'Berkane'], phone: '0600000010',
    fees: { deliveryFeeDefault: 20, returnFee: 10, codFeePercent: 0, cityFees: [{ city: 'Casablanca', fee: 35 }] },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
async function makeOrder(token, total, city = 'Nador') {
  const r = await request.post('/api/orders').set(auth(token)).send({
    client: { name: 'Client Test', phone: '0612345678', city, address: 'Rue test 12, quartier centre' },
    items: [{ productId: product._id, qty: 1 }],
    deliveryFee: total - 249,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const order = r.body.order;
  for (const status of ['confirmee', 'preparee']) {
    const s = await request.post(`/api/orders/${order._id}/status`).set(auth(token)).send({ status });
    assert.equal(s.status, 200, JSON.stringify(s.body));
  }
  return order;
}

it('company register: owner + company org, zero seller data, memberships in /auth/me', async () => {
  seller = await registerSeller('seller-p2@test.ma', 'SellerP2');
  sellerB = await registerSeller('sellerb-p2@test.ma', 'SellerB');
  company = await registerCompany('company-p2@test.ma', 'Livraison Rapide');
  companyY = await registerCompany('companyy-p2@test.ma', 'Autre Societe');
  assert.equal(company.organization.type, 'company');
  assert.match(company.organization.code, /^CMP-/);
  const me = await request.get('/api/auth/me').set(auth(company.token));
  assert.equal(me.status, 200);
  assert.equal(me.body.memberships.length, 1);
  assert.equal(me.body.memberships[0].role, 'owner');
  const shipments = await request.get('/api/shipments').set(auth(company.token));
  assert.deepEqual(shipments.body.shipments, []);
  const orders = await request.get('/api/orders').set(auth(company.token));
  assert.deepEqual(orders.body.orders, []); // no seller data before partnership
});

it('staff: owner creates dispatcher + couriers; dispatcher cannot confirm handovers', async () => {
  for (const [email, name, role] of [
    ['dispatcher-p2@test.ma', 'Dispatcher', 'dispatcher'],
    ['courier-p2@test.ma', 'Courier Un', 'livreur'],
    ['courier2-p2@test.ma', 'Courier Deux', 'livreur'],
  ]) {
    const r = await request.post('/api/company/staff').set(auth(company.token))
      .send({ name, email, password: 'password-123', role });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const login = await request.post('/api/auth/login').send({ email, password: 'password-123' });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    if (role === 'dispatcher') dispatcher = { ...login.body, id: r.body.user.id };
    else if (!courier) courier = { ...login.body, id: r.body.user.id };
    else courier2 = { ...login.body, id: r.body.user.id };
  }
  const confirm = await request.post('/api/company/finance/handovers/64b64c2f4f1a2b3c4d5e6f70/confirm')
    .set(auth(dispatcher.token)).send({ amount: 10 });
  assert.equal(confirm.status, 403);
  const staff = await request.get('/api/company/staff').set(auth(company.token));
  assert.equal(staff.body.staff.length, 4); // owner + dispatcher + 2 couriers
});

it('partnership: invite by code, accept, fees snapshot; no-partnership dispatch blocked', async () => {
  const p = await request.post('/api/products').set(auth(seller.token))
    .send({ name: 'Produit P2', price: 249, costPrice: 100, stock: 10 });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  product = p.body.product;
  order269 = await makeOrder(seller.token, 269);
  order249 = await makeOrder(seller.token, 249);

  // Seller B has no partnership with company: dispatch must fail.
  const inviteB = await request.post('/api/partnerships/invite').set(auth(sellerB.token))
    .send({ code: company.organization.code });
  assert.equal(inviteB.status, 201);
  const blocked = await request.post('/api/shipments/dispatch').set(auth(sellerB.token))
    .send({ partnershipId: inviteB.body.partnership.id, orderId: order269._id });
  assert.equal(blocked.status, 403); // invited, not active

  const invite = await request.post('/api/partnerships/invite').set(auth(seller.token))
    .send({ code: company.organization.code });
  assert.equal(invite.status, 201, JSON.stringify(invite.body));
  partnership = invite.body.partnership;
  // Inviter cannot accept own invite.
  const selfAccept = await request.post(`/api/partnerships/${partnership.id}/respond`)
    .set(auth(seller.token)).send({ accept: true });
  assert.equal(selfAccept.status, 403);
  const accept = await request.post(`/api/partnerships/${partnership.id}/respond`)
    .set(auth(company.token)).send({ accept: true });
  assert.equal(accept.status, 200, JSON.stringify(accept.body));
  assert.equal(accept.body.partnership.status, 'active');
  assert.equal(accept.body.partnership.feeAgreement.deliveryFeeDefault, 20);
});

it('dispatch + accept + assign + bulk: shipment visible to both, invisible to others', async () => {
  const d1 = await request.post('/api/shipments/dispatch').set(auth(seller.token))
    .set('Idempotency-Key', 'dispatch-269')
    .send({ partnershipId: partnership.id, orderId: order269._id });
  assert.equal(d1.status, 201, JSON.stringify(d1.body));
  shipment1 = d1.body.shipment;
  assert.equal(shipment1.code, order269.number);
  assert.equal(shipment1.feeSnapshot.totalFee, 20);
  // Idempotent replay: same response, no duplicate shipment.
  const replay = await request.post('/api/shipments/dispatch').set(auth(seller.token))
    .set('Idempotency-Key', 'dispatch-269')
    .send({ partnershipId: partnership.id, orderId: order269._id });
  assert.equal(replay.status, 201);
  assert.equal(replay.body.shipment.id, shipment1.id);
  assert.equal(await models.Shipment.countDocuments({ orderId: order269._id }), 1);

  const d2 = await request.post('/api/shipments/dispatch').set(auth(seller.token))
    .send({ partnershipId: partnership.id, orderId: order249._id });
  assert.equal(d2.status, 201, JSON.stringify(d2.body));
  shipment2 = d2.body.shipment;

  // Cross-tenant: seller B and company Y see nothing.
  for (const token of [sellerB.token, companyY.token]) {
    const read = await request.get(`/api/shipments/${shipment1.id}`).set(auth(token));
    assert.equal(read.status, 404);
    assert.ok(!JSON.stringify(read.body).includes('0612345678'));
  }
  const bulk = await request.post('/api/shipments/bulk-accept').set(auth(dispatcher.token))
    .send({ shipmentIds: [shipment1.id, shipment2.id] });
  assert.equal(bulk.status, 200, JSON.stringify(bulk.body));
  assert.equal(bulk.body.accepted, 2);
  const bulkAssign = await request.post('/api/shipments/bulk-assign').set(auth(dispatcher.token))
    .send({ shipmentIds: [shipment1.id, shipment2.id], courierId: courier.id });
  assert.equal(bulkAssign.body.assigned, 2);
});

it('courier isolation + attempts + no-backwards + duplicate/concurrent delivery posts once', async () => {
  // Other courier cannot see or deliver.
  const other = await request.get(`/api/shipments/${shipment1.id}`).set(auth(courier2.token));
  assert.equal(other.status, 404);
  const mine = await request.get('/api/shipments').set(auth(courier.token));
  assert.equal(mine.body.shipments.length, 2);
  assert.equal(mine.body.shipments[0].client.phone, '0612345678'); // active: full PII for courier

  const out = await request.post(`/api/shipments/${shipment1.id}/status`).set(auth(courier.token))
    .send({ status: 'out_for_delivery' });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  const attempt = await request.post(`/api/shipments/${shipment1.id}/attempt`).set(auth(courier.token))
    .send({ reason: 'absent', rescheduleDate: '2026-12-24' });
  assert.equal(attempt.status, 200);
  assert.equal(attempt.body.shipment.attempts.length, 1);
  const backwards = await request.post(`/api/shipments/${shipment1.id}/status`).set(auth(courier.token))
    .send({ status: 'assigned' });
  assert.equal(backwards.status, 400);

  // Concurrent duplicate delivery: one 200, one 409, ledger once.
  const [r1, r2] = await Promise.all([
    request.post(`/api/shipments/${shipment1.id}/status`).set(auth(courier.token))
      .send({ status: 'delivered', cashCollected: 269 }),
    request.post(`/api/shipments/${shipment1.id}/status`).set(auth(courier.token))
      .send({ status: 'delivered', cashCollected: 269 }),
  ]);
  assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);
  const dup = await request.post(`/api/shipments/${shipment1.id}/status`).set(auth(courier.token))
    .send({ status: 'delivered', cashCollected: 269 });
  assert.equal(dup.status, 409);
  assert.equal(await models.LedgerEntry.countDocuments({
    shipmentId: shipment1.id, type: 'cash_collected',
  }), 1);
  // Closed shipment: courier sees masked client data.
  const closed = await request.get(`/api/shipments/${shipment1.id}`).set(auth(courier.token));
  assert.ok(!closed.body.shipment.client.phone.includes('123456'));
});

it('money journey: deliver 249 too -> collected 518, fees 40, seller due 478 (ledger)', async () => {
  await request.post(`/api/shipments/${shipment2.id}/status`).set(auth(courier.token))
    .send({ status: 'out_for_delivery' });
  const delivered = await request.post(`/api/shipments/${shipment2.id}/status`).set(auth(courier.token))
    .set('Idempotency-Key', 'deliver-249')
    .send({ status: 'delivered', cashCollected: 249 });
  assert.equal(delivered.status, 200, JSON.stringify(delivered.body));
  const replay = await request.post(`/api/shipments/${shipment2.id}/status`).set(auth(courier.token))
    .set('Idempotency-Key', 'deliver-249')
    .send({ status: 'delivered', cashCollected: 249 });
  assert.equal(replay.status, 200); // replay, not 409
  assert.equal(replay.body.idempotentReplay, true);

  const balances = await request.get('/api/company/finance/balances').set(auth(company.token));
  assert.equal(balances.status, 200, JSON.stringify(balances.body));
  const t = balances.body.balances.totals;
  assert.equal(t.collected, 518);
  assert.equal(t.companyFees, 40);
  assert.equal(t.sellerDue, 478);
  const courierBal = balances.body.balances.byCourier.find((c) => c.courierId === courier.id);
  assert.equal(courierBal.outstanding, 518);
  // Seller finance sees the same due.
  const sellerBal = await request.get('/api/finance/balances').set(auth(seller.token));
  assert.equal(sellerBal.body.balances.sellerDue, 478);
});

it('courier handover: report does not reduce, owner confirm does, mismatch = discrepancy', async () => {
  const report = await request.post('/api/company/finance/handovers').set(auth(courier.token))
    .send({ amount: 500 });
  assert.equal(report.status, 201, JSON.stringify(report.body));
  let balances = await request.get('/api/company/finance/balances').set(auth(company.token));
  assert.equal(balances.body.balances.byCourier[0].outstanding, 518); // report alone: no change
  // Courier cannot confirm own handover (not owner).
  const self = await request.post(`/api/company/finance/handovers/${report.body.handover._id}/confirm`)
    .set(auth(courier.token)).send({ amount: 500 });
  assert.equal(self.status, 403);
  const confirm = await request.post(`/api/company/finance/handovers/${report.body.handover._id}/confirm`)
    .set(auth(company.token)).send({ amount: 518 });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.body));
  assert.equal(confirm.body.discrepancy, 18);
  balances = await request.get('/api/company/finance/balances').set(auth(company.token));
  assert.equal(balances.body.balances.byCourier[0].outstanding, 0);
});

it('settlement: company reports 478, seller confirms, outstanding settles', async () => {
  const report = await request.post('/api/company/finance/settlements').set(auth(company.token))
    .send({ partnershipId: partnership.id, amount: 478 });
  assert.equal(report.status, 201, JSON.stringify(report.body));
  const list = await request.get('/api/finance/company-settlements').set(auth(seller.token));
  assert.equal(list.body.settlements.length, 1);
  const confirm = await request.post(`/api/finance/company-settlements/${report.body.settlement._id}/confirm`)
    .set(auth(seller.token)).send({ amount: 478 });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.body));
  assert.equal(confirm.body.discrepancy, 0);
  const sellerBal = await request.get('/api/finance/balances').set(auth(seller.token));
  assert.equal(sellerBal.body.balances.outstanding, 0);
  const dash = await request.get('/api/company/dashboard').set(auth(company.token));
  assert.equal(dash.body.dashboard.outstandingToSellers, 0);
  assert.equal(dash.body.dashboard.delivered, 2);
});

it('reject + re-dispatch, refused -> returned -> seller receipt restores stock once', async () => {
  const order = await makeOrder(seller.token, 269);
  const stockBefore = (await models.Product.findById(product._id)).stock;
  const d = await request.post('/api/shipments/dispatch').set(auth(seller.token))
    .send({ partnershipId: partnership.id, orderId: order._id });
  assert.equal(d.status, 201);
  const rejected = await request.post(`/api/shipments/${d.body.shipment.id}/reject`)
    .set(auth(dispatcher.token)).send({ reason: 'Zone non couverte' });
  assert.equal(rejected.status, 200);
  // Re-dispatch works after rejection.
  const d2 = await request.post('/api/shipments/dispatch').set(auth(seller.token))
    .send({ partnershipId: partnership.id, orderId: order._id });
  assert.equal(d2.status, 201, JSON.stringify(d2.body));
  const sid = d2.body.shipment.id;
  await request.post(`/api/shipments/${sid}/accept`).set(auth(dispatcher.token)).send({});
  // Reassign: courier2 first, then courier; only courier can deliver.
  await request.post(`/api/shipments/${sid}/assign`).set(auth(dispatcher.token)).send({ courierId: courier2.id });
  await request.post(`/api/shipments/${sid}/assign`).set(auth(dispatcher.token)).send({ courierId: courier.id });
  const wrongCourier = await request.post(`/api/shipments/${sid}/status`).set(auth(courier2.token))
    .send({ status: 'out_for_delivery' });
  assert.equal(wrongCourier.status, 404);
  await request.post(`/api/shipments/${sid}/status`).set(auth(courier.token)).send({ status: 'out_for_delivery' });
  const refused = await request.post(`/api/shipments/${sid}/status`).set(auth(courier.token))
    .send({ status: 'refused', refusalReason: 'prix' });
  assert.equal(refused.status, 200, JSON.stringify(refused.body));
  await request.post(`/api/shipments/${sid}/status`).set(auth(dispatcher.token)).send({ status: 'returned' });
  const receipt = await request.post(`/api/shipments/${sid}/status`).set(auth(seller.token))
    .send({ status: 'returned_to_seller' });
  assert.equal(receipt.status, 200, JSON.stringify(receipt.body));
  const stockAfter = (await models.Product.findById(product._id)).stock;
  assert.equal(stockAfter, stockBefore + 1); // restored exactly once
  const dupReceipt = await request.post(`/api/shipments/${sid}/status`).set(auth(seller.token))
    .send({ status: 'returned_to_seller' });
  assert.equal(dupReceipt.status, 409);
  assert.equal((await models.Product.findById(product._id)).stock, stockBefore + 1);
});

it('dispute + correction: other side sees it, resolution posts compensating entry', async () => {
  const raise = await request.post('/api/disputes').set(auth(seller.token)).send({
    partnershipId: partnership.id, shipmentId: shipment1.id,
    reason: 'Frais facturé 20 au lieu de 15 convenu', amount: 5,
  });
  assert.equal(raise.status, 201, JSON.stringify(raise.body));
  const companyView = await request.get('/api/disputes').set(auth(company.token));
  assert.equal(companyView.body.disputes.length, 1);
  const resolve = await request.post(`/api/disputes/${raise.body.dispute._id}/resolve`)
    .set(auth(company.token)).send({ resolutionNote: 'Correction de 5 MAD accordée', correctionAmount: 5 });
  assert.equal(resolve.status, 200, JSON.stringify(resolve.body));
  assert.equal(resolve.body.dispute.status, 'resolved');
  assert.ok(resolve.body.dispute.correctionEntryId);
  const sellerBal = await request.get('/api/finance/balances').set(auth(seller.token));
  assert.equal(sellerBal.body.balances.sellerDue, 483); // 478 + 5 correction
});

it('deactivated courier token stops working (401); audit log recorded actions', async () => {
  const off = await request.patch(`/api/company/staff/${courier2.id}`).set(auth(company.token))
    .send({ active: false });
  assert.equal(off.status, 200);
  const me = await request.get('/api/auth/me').set(auth(courier2.token));
  assert.equal(me.status, 401);
  const auditRes = await request.get('/api/audit?limit=100').set(auth(company.token));
  assert.equal(auditRes.status, 200);
  const actions = auditRes.body.audit.map((a) => a.action);
  for (const expected of ['partnership.accept', 'shipment.dispatch', 'shipment.delivered',
    'finance.handover_confirm', 'finance.settlement_confirm', 'dispute.resolve']) {
    assert.ok(actions.includes(expected), `audit missing ${expected}: ${actions.join(',')}`);
  }
});

it('unauthorized + forged orgId denied; /api/v1 alias works', async () => {
  const noToken = await request.get('/api/shipments');
  assert.equal(noToken.status, 401);
  const forged = await request.get(`/api/company/dashboard?orgId=${companyY.organization.id}`)
    .set(auth(company.token));
  assert.equal(forged.status, 403);
  const v1 = await request.get('/api/v1/company/dashboard').set(auth(company.token));
  assert.equal(v1.status, 200);
  const sellerCompany = await request.get('/api/company/dashboard').set(auth(sellerB.token));
  assert.equal(sellerCompany.status, 403);
});

it('user can belong to seller + company orgs', async () => {
  const created = await request.post('/api/auth/company-org').set(auth(sellerB.token))
    .send({ companyName: 'SellerB Livraison', city: 'Oujda', zones: ['Oujda'] });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.memberships.length, 2);
  const dash = await request.get('/api/company/dashboard').set(auth(sellerB.token));
  assert.equal(dash.status, 200);
});
