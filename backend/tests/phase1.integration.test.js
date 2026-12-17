'use strict';
/**
 * Phase 1 integration tests against a REAL MongoDB (mongodb-memory-server):
 * financial ledger, organizations, provider recording, stock history,
 * dashboard metrics. Skipped with the actual error if Mongo is unavailable.
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'phase1-test-secret-0123456789abcdef';
process.env.NODE_ENV = 'test';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

let mongod = null;
let skipReason = null;
let request; let mongoose; let models;

before(async () => {
  try {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    // dbPath on the home filesystem: /tmp may be a small tmpfs and mongod
    // refuses to start with <500MB free there.
    const fs = require('fs'); const os = require('os'); const path2 = require('path');
    fs.mkdirSync(path2.join(os.homedir(), '.cache'), { recursive: true });
    const dbPath = fs.mkdtempSync(path2.join(os.homedir(), '.cache', 'wassel-mongo-'));
    mongod = await MongoMemoryServer.create({ instance: { dbPath } });
    mongod.__dbPath = dbPath;
    mongoose = require('mongoose');
    await mongoose.connect(mongod.getUri());
    models = require('../src/models');
    await mongoose.syncIndexes();
    request = require('supertest')(require('../src/app'));
  } catch (err) {
    skipReason = `MongoDB unavailable in this environment: ${err.message}`;
    console.error('[phase1] SKIPPED:', skipReason);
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
let A; let B; let livreur; let p1; let p2; let order1; let order2;

async function register(email, name) {
  const r = await request.post('/api/auth/register')
    .send({ name, email, password: 'password-123', shopName: `${name} Shop` });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body;
}
async function createOrder(token, body) {
  const r = await request.post('/api/orders').set(auth(token)).send(body);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.order;
}
async function status(token, id, body) {
  return request.post(`/api/orders/${id}/status`).set(auth(token)).send(body);
}
async function walk(token, id, steps) {
  for (const s of steps) {
    const r = await status(token, id, typeof s === 'string' ? { status: s } : s);
    assert.equal(r.status, 200, `${JSON.stringify(s)} -> ${JSON.stringify(r.body)}`);
  }
}
async function balances(token) {
  const r = await request.get('/api/finance/balances').set(auth(token));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
}

it('org: auto-created on register, livreur membership, exposed in /auth/me', async () => {
  A = await register('phase1-a@test.ma', 'Vendeur Phase1');
  B = await register('phase1-b@test.ma', 'Vendeur Autre');
  assert.ok(A.organization && A.organization.id, 'organization returned at register');
  assert.equal(A.organization.type, 'seller');
  assert.equal(A.organization.membershipRole, 'owner');
  assert.notEqual(A.organization.id, B.organization.id);

  const mkLivreur = await request.post('/api/auth/livreurs').set(auth(A.token))
    .send({ name: 'Livreur Phase1', email: 'phase1-livreur@test.ma', password: 'password-123', commissionPerDelivery: 20 });
  assert.equal(mkLivreur.status, 201, JSON.stringify(mkLivreur.body));
  const login = await request.post('/api/auth/login')
    .send({ email: 'phase1-livreur@test.ma', password: 'password-123' });
  assert.equal(login.status, 200);
  livreur = { token: login.body.token, user: login.body.user };
  assert.equal(login.body.organization.id, A.organization.id, 'livreur belongs to seller org');
  assert.equal(login.body.organization.membershipRole, 'livreur');

  const me = await request.get('/api/auth/me').set(auth(A.token));
  assert.equal(me.body.organization.id, A.organization.id);
  const memberships = await models.Membership.find({ orgId: A.organization.id });
  assert.equal(memberships.length, 2, 'owner + livreur memberships');
});

it('ledger: 269 + 249 = 518 collected, 40 commission, 478 seller due FROM LEDGER', async () => {
  const mk = async (name, price, stock) => {
    const r = await request.post('/api/products').set(auth(A.token))
      .send({ name, price, costPrice: price / 2, stock });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.product;
  };
  p1 = await mk('Chaussures P1', 249, 10);
  p2 = await mk('Ensemble P1', 229, 10);

  order1 = await createOrder(A.token, {
    client: { name: 'Client 269', phone: '0611111112', city: 'Nador', address: 'Quartier centre' },
    items: [{ productId: p1._id, qty: 1 }], deliveryFee: 20, livreurId: livreur.user.id,
  });
  order2 = await createOrder(A.token, {
    client: { name: 'Client 249', phone: '0622222223', city: 'Casablanca', address: 'Maârif' },
    items: [{ productId: p2._id, qty: 1 }], deliveryFee: 20, livreurId: livreur.user.id,
  });
  assert.equal(order1.total, 269);
  assert.equal(order2.total, 249);

  await walk(A.token, order1._id, ['confirmee', 'preparee']);
  await walk(livreur.token, order1._id, ['en_livraison']);

  // Expected cash is recorded when the parcel goes out.
  let bal = (await balances(A.token)).balances;
  assert.equal(bal.expected, 269);
  assert.equal(bal.collected, 0);

  // Concurrent duplicate delivery: one wins, ledger posts exactly once.
  const [r1, r2] = await Promise.all([
    status(livreur.token, order1._id, { status: 'livree', cashReceived: 269 }),
    status(livreur.token, order1._id, { status: 'livree', cashReceived: 269 }),
  ]);
  assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);
  // Sequential duplicate retry also cannot double-post.
  assert.equal((await status(livreur.token, order1._id, { status: 'livree', cashReceived: 269 })).status, 409);

  await walk(A.token, order2._id, ['confirmee', 'preparee']);
  await walk(livreur.token, order2._id, ['en_livraison', { status: 'livree', cashReceived: 249 }]);

  bal = (await balances(A.token)).balances;
  assert.equal(bal.expected, 518);
  assert.equal(bal.collected, 518, '269 + 249 from ledger entries');
  assert.equal(bal.commissions, 40);
  assert.equal(bal.sellerDue, 478, '518 - 40 from ledger entries');
  assert.equal(bal.outstanding, 478);

  const ledgerRes = await request.get('/api/finance/ledger?limit=100').set(auth(A.token));
  assert.equal(ledgerRes.status, 200);
  const collected = ledgerRes.body.entries.filter((e) => e.type === 'cash_collected');
  assert.equal(collected.length, 2, 'exactly one cash_collected per order');
  assert.ok(ledgerRes.body.entries.every((e) => e.currency === 'MAD'));

  // Outstanding per livreur.
  const withBy = await balances(A.token);
  const mine = withBy.outstandingByLivreur.find((b) => b.livreurId === livreur.user.id);
  assert.ok(mine && mine.outstanding === 478 && mine.livreurName === 'Livreur Phase1');

  // Livreur sees only his own balances/entries.
  const livreurBal = (await balances(livreur.token)).balances;
  assert.equal(livreurBal.sellerDue, 478);
  const livreurLedger = await request.get('/api/finance/ledger').set(auth(livreur.token));
  assert.ok(livreurLedger.body.entries.every((e) => String(e.livreurId) === livreur.user.id));
});

it('ledger isolation: other seller sees nothing, cannot correct or read', async () => {
  const balB = (await balances(B.token)).balances;
  assert.equal(balB.collected, 0);
  assert.equal(balB.entriesCount, 0);
  const ledgerB = await request.get('/api/finance/ledger').set(auth(B.token));
  assert.equal(ledgerB.body.total, 0);
  const entriesA = await models.LedgerEntry.find({ sellerId: A.user.id }).select('_id');
  const steal = await request.post('/api/finance/corrections').set(auth(B.token))
    .send({ amount: -478, reason: 'vol', reversesEntryId: String(entriesA[0]._id) });
  assert.equal(steal.status, 404, 'cannot reference another seller entry');
});

it('handover: report does not reduce outstanding, confirm does, mismatch = discrepancy', async () => {
  const report = await request.post('/api/finance/handovers').set(auth(livreur.token))
    .send({ amount: 478, note: 'Cash du jour', idempotencyKey: 'handover-test-1' });
  assert.equal(report.status, 201, JSON.stringify(report.body));
  const handoverId = report.body.handover._id;

  // Same idempotency key: no duplicate handover.
  const dup = await request.post('/api/finance/handovers').set(auth(livreur.token))
    .send({ amount: 478, idempotencyKey: 'handover-test-1' });
  assert.equal(dup.body.duplicate, true);
  assert.equal(dup.body.handover._id, handoverId);

  let bal = (await balances(A.token)).balances;
  assert.equal(bal.reported, 478);
  assert.equal(bal.outstanding, 478, 'reported only: still outstanding');

  // Livreur cannot confirm his own handover.
  assert.equal((await request.post(`/api/finance/handovers/${handoverId}/confirm`)
    .set(auth(livreur.token)).send({ amount: 478 })).status, 403);

  // Seller confirms 460 received: discrepancy -18, outstanding 18.
  const confirm = await request.post(`/api/finance/handovers/${handoverId}/confirm`)
    .set(auth(A.token)).send({ amount: 460 });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.body));
  assert.equal(confirm.body.discrepancy, -18);
  assert.equal(confirm.body.handover.status, 'discrepancy');

  bal = (await balances(A.token)).balances;
  assert.equal(bal.confirmedHandovers, 460);
  assert.equal(bal.discrepancies, -18);
  assert.equal(bal.outstanding, 18);

  // Confirming again is a conflict, never a second settlement.
  assert.equal((await request.post(`/api/finance/handovers/${handoverId}/confirm`)
    .set(auth(A.token)).send({ amount: 460 })).status, 409);
  bal = (await balances(A.token)).balances;
  assert.equal(bal.confirmedHandovers, 460);
});

it('correction: compensating entry adjusts due, original untouched, reason required', async () => {
  assert.equal((await request.post('/api/finance/corrections').set(auth(A.token))
    .send({ amount: -18 })).status, 400, 'reason is mandatory');
  assert.equal((await request.post('/api/finance/corrections').set(auth(livreur.token))
    .send({ amount: -18, reason: 'livreur attempt' })).status, 403);

  const before = await models.LedgerEntry.countDocuments({ sellerId: A.user.id });
  const corr = await request.post('/api/finance/corrections').set(auth(A.token))
    .send({ amount: -18, reason: 'Écart de remise accepté après vérification', livreurId: livreur.user.id });
  assert.equal(corr.status, 201, JSON.stringify(corr.body));
  assert.equal(corr.body.entry.type, 'correction');
  const afterCount = await models.LedgerEntry.countDocuments({ sellerId: A.user.id });
  assert.equal(afterCount, before + 1, 'correction ADDS an entry, never edits');

  const bal = (await balances(A.token)).balances;
  assert.equal(bal.sellerDue, 460, '478 - 18 correction');
  assert.equal(bal.outstanding, 0, '460 due - 460 confirmed');

  // Model-level immutability: updates/deletes are refused.
  await assert.rejects(
    models.LedgerEntry.updateOne({ _id: corr.body.entry._id }, { $set: { amount: 0 } }),
    /immutable/
  );
  await assert.rejects(
    models.LedgerEntry.deleteOne({ _id: corr.body.entry._id }),
    /immutable/
  );
});

it('provider: record-only fields, reported cash discrepancy, settlement recorded', async () => {
  const order = await createOrder(A.token, {
    client: { name: 'Client Provider', phone: '0633333334', city: 'Agadir', address: 'Talborjt' },
    items: [{ productId: p1._id, qty: 1 }], deliveryFee: 29,
    providerName: 'Sendit', providerService: 'Standard', shipmentRef: 'SND-001',
    trackingRef: 'AWB-123', providerFee: 29, providerStatus: 'en transit',
  });
  assert.equal(order.providerName, 'Sendit');
  assert.equal(order.carrier, 'Sendit', 'legacy mirror');
  assert.equal(order.awb, 'AWB-123');
  assert.equal(order.total, 278);

  await walk(A.token, order._id, ['confirmee', 'preparee', 'en_livraison',
    { status: 'livree', cashReceived: 278 }]);
  // External provider: commission recorded = provider fee 29, due = 249.
  let bal = (await balances(A.token)).balances;
  assert.equal(bal.sellerDue, 460 + 249);

  // Provider reports 240 instead of 249 due: discrepancy -9 recorded.
  const patch = await request.patch(`/api/orders/${order._id}`).set(auth(A.token))
    .send({ providerReportedCash: 240, providerStatus: 'livré, cash rapporté' });
  assert.equal(patch.status, 200, JSON.stringify(patch.body));
  assert.equal(patch.body.providerDiscrepancy, -9);
  assert.equal(patch.body.providerExpectedDue, 249);

  bal = (await balances(A.token)).balances;
  assert.equal(bal.settlements, 240);
  assert.equal(bal.discrepancies, -18 + -9);
  assert.equal(bal.outstanding, 249 - 240);

  // Standalone settlement record (money received outside Wassel).
  const settle = await request.post('/api/finance/settlements').set(auth(A.token))
    .send({ amount: 9, providerName: 'Sendit', note: 'Complément reçu par virement' });
  assert.equal(settle.status, 201, JSON.stringify(settle.body));
  bal = (await balances(A.token)).balances;
  assert.equal(bal.outstanding, 0);
});

it('stock history: reserve/deduct/restore recorded, return restores once', async () => {
  const before = await request.get(`/api/products/${p2._id}/history`).set(auth(A.token));
  assert.equal(before.status, 200);
  const types = before.body.movements.map((m) => m.type);
  assert.ok(types.includes('create') && types.includes('reserve') && types.includes('deduct'),
    `expected create/reserve/deduct, got ${types}`);

  const order = await createOrder(A.token, {
    client: { name: 'Client Retour P1', phone: '0644444445', city: 'Oujda', address: 'Centre' },
    items: [{ productId: p2._id, qty: 2 }], deliveryFee: 0, livreurId: livreur.user.id,
  });
  await walk(A.token, order._id, ['confirmee', 'preparee']);
  await walk(livreur.token, order._id, ['en_livraison',
    { status: 'refusee', refusalReason: 'fausse_commande' }]);

  // Refusal reversed the COD expectation in the ledger.
  const bal = (await balances(A.token)).balances;
  const entries = await models.LedgerEntry.find({ orderId: order._id });
  assert.ok(entries.some((e) => e.type === 'cod_expected'));
  assert.ok(entries.some((e) => e.type === 'correction' && e.meta.appliesTo === 'cod_expected'));
  assert.ok(!entries.some((e) => e.type === 'cash_collected'));
  assert.ok(bal.expected >= 0);

  const [a, b] = await Promise.all([
    status(A.token, order._id, { status: 'retour_recue' }),
    status(A.token, order._id, { status: 'retour_recue' }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);

  const history = await request.get(`/api/products/${p2._id}/history`).set(auth(A.token));
  const restores = history.body.movements.filter(
    (m) => m.type === 'restore' && String(m.orderId) === String(order._id));
  assert.equal(restores.length, 1, 'exactly one restore movement');
  assert.equal(restores[0].qty, 2);
  const product = (await request.get('/api/products').set(auth(A.token)))
    .body.products.find((p) => p._id === p2._id);
  assert.equal(product.stock, 9, '10 - 1 delivered - 2 out + 2 restored');

  // Livreur and other seller cannot read stock history.
  assert.equal((await request.get(`/api/products/${p2._id}/history`).set(auth(livreur.token))).status, 403);
  assert.equal((await request.get(`/api/products/${p2._id}/history`).set(auth(B.token))).status, 404);
});

it('dashboard: metrics match real data incl. ledger; livreur summary scoped', async () => {
  const stats = await request.get('/api/stats/summary').set(auth(A.token));
  assert.equal(stats.status, 200);
  const d = stats.body.dashboard;
  assert.equal(d.totalOrders, 4);
  assert.equal(d.deliveredOrders, 3);
  assert.equal(d.returnedOrders, 1);
  assert.equal(d.deliverySuccessRate, 75);
  assert.equal(d.cashCollected, 518 + 278);
  assert.equal(d.sellerDue, stats.body.finance.sellerDue);
  assert.equal(d.stock.products, 2);
  assert.ok(d.stock.unitsInStock > 0);

  const livreurStats = await request.get('/api/stats/summary').set(auth(livreur.token));
  assert.equal(livreurStats.status, 200);
  assert.ok(livreurStats.body.livreurSummary);
  assert.equal(livreurStats.body.livreurSummary.deliveredToday, 2);
  assert.equal(livreurStats.body.profit.netProfit, undefined, 'no margins for livreur');
});

it('settings: providers list + org rename sync; validation holds', async () => {
  const put = await request.put('/api/settings').set(auth(A.token)).send({
    shopName: 'Boutique Phase1 Renommée',
    providers: [
      { name: 'Sendit', service: 'Standard', defaultFee: 29 },
      { name: 'Amana', service: 'Express', defaultFee: 35 },
    ],
  });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.equal(put.body.settings.providers.length, 2);
  const me = await request.get('/api/auth/me').set(auth(A.token));
  assert.equal(me.body.organization.name, 'Boutique Phase1 Renommée');
  const bad = await request.put('/api/settings').set(auth(A.token))
    .send({ providers: [{ name: { $ne: null } }] });
  assert.equal(bad.status, 400);
});
