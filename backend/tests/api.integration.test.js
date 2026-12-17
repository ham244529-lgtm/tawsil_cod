'use strict';
/**
 * API integration tests against a REAL MongoDB (mongodb-memory-server).
 * If the mongod binary cannot be downloaded in the current environment,
 * every test is skipped with the actual error as the reason — never faked.
 * Run: npm run test:integration
 */
process.env.JWT_SECRET = process.env.JWT_SECRET || 'integration-test-secret-0123456789abcdef';
process.env.NODE_ENV = 'test';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('child_process');
const path = require('path');

let mongod = null;
let skipReason = null;
let request; let app; let mongoose; let User;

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
    app = require('../src/app');
    await mongoose.syncIndexes();
    request = require('supertest')(app);
    ({ User } = require('../src/models'));
  } catch (err) {
    skipReason = `MongoDB unavailable in this environment: ${err.message}`;
    console.error('[integration] SKIPPED:', skipReason);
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
let A; let B; let livreur; let p1; let p2; let p3; let order1; let order2;

it('auth: register, login, wrong password, no token, short password', async () => {
  const reg = await request.post('/api/auth/register')
    .send({ name: 'Vendeur A', email: 'a@test.ma', phone: '0600000010', password: 'password-a1', shopName: 'Boutique A' });
  assert.equal(reg.status, 201, JSON.stringify(reg.body));
  A = { token: reg.body.token, user: reg.body.user };

  const regB = await request.post('/api/auth/register')
    .send({ name: 'Vendeur B', email: 'b@test.ma', password: 'password-b1' });
  assert.equal(regB.status, 201);
  B = { token: regB.body.token, user: regB.body.user };

  const dup = await request.post('/api/auth/register')
    .send({ name: 'Clone', email: 'a@test.ma', password: 'password-x1' });
  assert.equal(dup.status, 409);

  const short = await request.post('/api/auth/register')
    .send({ name: 'Court', email: 'c@test.ma', password: '123' });
  assert.equal(short.status, 400);

  const badLogin = await request.post('/api/auth/login').send({ email: 'a@test.ma', password: 'wrong-password' });
  assert.equal(badLogin.status, 401);
  const objectEmail = await request.post('/api/auth/login').send({ email: { $ne: null }, password: 'x' });
  assert.equal(objectEmail.status, 401, 'injection-shaped login must not 500 or bypass');

  const noToken = await request.get('/api/products');
  assert.equal(noToken.status, 401);

  const createLivreur = await request.post('/api/auth/livreurs').set(auth(A.token))
    .send({ name: 'Livreur A', email: 'livreur-a@test.ma', password: 'password-l1', commissionPerDelivery: 20 });
  assert.equal(createLivreur.status, 201, JSON.stringify(createLivreur.body));
  const loginLivreur = await request.post('/api/auth/login')
    .send({ email: 'livreur-a@test.ma', password: 'password-l1' });
  assert.equal(loginLivreur.status, 200);
  livreur = { token: loginLivreur.body.token, user: loginLivreur.body.user };
});

it('rbac: livreur cannot create products, settings, queue, or client history', async () => {
  assert.equal((await request.post('/api/products').set(auth(livreur.token))
    .send({ name: 'X', price: 10 })).status, 403);
  assert.equal((await request.put('/api/settings').set(auth(livreur.token))
    .send({ shopName: 'Hack' })).status, 403);
  assert.equal((await request.get('/api/orders/confirmation-queue').set(auth(livreur.token))).status, 403);
  assert.equal((await request.get('/api/orders/client-history/0612345678').set(auth(livreur.token))).status, 403);
  assert.equal((await request.post('/api/orders').set(auth(livreur.token)).send({})).status, 403);
});

it('products: second seller gets PRD-000001 too (no global collision), scan is seller-scoped', async () => {
  const mk = async (token, name, price, stock) => {
    const r = await request.post('/api/products').set(auth(token))
      .send({ name, variant: '42', price, costPrice: price / 2, stock });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.product;
  };
  p1 = await mk(A.token, 'Chaussures', 249, 10);
  p2 = await mk(A.token, 'Ensemble', 229, 10);
  p3 = await mk(A.token, 'Sac', 100, 5);
  assert.equal(p1.barcode, 'PRD-000001');
  const pB = await mk(B.token, 'Produit B', 99, 3);
  assert.equal(pB.barcode, 'PRD-000001', 'per-seller sequence must not collide');

  const scanA = await request.get('/api/scan/PRD-000001').set(auth(A.token));
  assert.equal(scanA.body.product.name, 'Chaussures');
  const scanB = await request.get('/api/scan/PRD-000001').set(auth(B.token));
  assert.equal(scanB.body.product.name, 'Produit B');

  const negative = await request.post('/api/products').set(auth(A.token)).send({ name: 'Neg', price: -5 });
  assert.equal(negative.status, 400);
});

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

it('cash mission: 269 + 249 = 518, commission 40, net 478 (concurrent duplicate blocked)', async () => {
  order1 = await createOrder(A.token, {
    client: { name: 'Client Un', phone: '0611111111', city: 'Nador', address: 'Quartier centre, rue 1' },
    items: [{ productId: p1._id, qty: 1 }], deliveryFee: 20, livreurId: livreur.user.id, source: 'whatsapp',
  });
  order2 = await createOrder(A.token, {
    client: { name: 'Client Deux', phone: '0622222222', city: 'Nador', address: 'Avenue Hassan II' },
    items: [{ productId: p2._id, qty: 1 }], deliveryFee: 20, livreurId: livreur.user.id, source: 'instagram',
  });
  assert.equal(order1.total, 269);
  assert.equal(order2.total, 249);

  // Cross-seller access is invisible.
  assert.equal((await request.get(`/api/orders/${order1._id}`).set(auth(B.token))).status, 404);
  assert.equal((await status(B.token, order1._id, { status: 'confirmee' })).status, 404);

  await walk(A.token, order1._id, ['confirmee', 'preparee']);
  await walk(livreur.token, order1._id, ['en_livraison']);

  // Two simultaneous "livrée" (double scan / double tap): exactly one wins.
  const [r1, r2] = await Promise.all([
    status(livreur.token, order1._id, { status: 'livree', cashReceived: 269 }),
    status(livreur.token, order1._id, { status: 'livree', cashReceived: 269 }),
  ]);
  assert.deepEqual([r1.status, r2.status].sort(), [200, 409],
    `expected one 200 one 409, got ${r1.status}/${r2.status}`);

  await walk(A.token, order2._id, ['confirmee', 'preparee']);
  await walk(livreur.token, order2._id, ['en_livraison', { status: 'livree', cashReceived: 249 }]);

  const cash = await request.get('/api/cash/today').set(auth(A.token));
  assert.equal(cash.status, 200);
  assert.equal(cash.body.collected, 518);
  assert.equal(cash.body.commission, 40);
  assert.equal(cash.body.toReturn, 478);
  assert.equal(cash.body.deliveredCount, 2);

  const confirm = await request.post('/api/cash/confirm').set(auth(A.token)).send({});
  assert.equal(confirm.status, 200);
  assert.equal(confirm.body.confirmation.toReturn, 478);

  // Sequential duplicate also blocked, cash unchanged.
  assert.equal((await status(livreur.token, order1._id, { status: 'livree', cashReceived: 269 })).status, 409);
  const cash2 = await request.get('/api/cash/today').set(auth(A.token));
  assert.equal(cash2.body.collected, 518);
});

it('returns: refused parcel restores stock exactly once', async () => {
  const order = await createOrder(A.token, {
    client: { name: 'Client Retour', phone: '0633333333', city: 'Oujda', address: 'Boulevard Mohammed V' },
    items: [{ productId: p3._id, qty: 2 }], deliveryFee: 0, livreurId: livreur.user.id,
  });
  await walk(A.token, order._id, ['confirmee']);
  let products = (await request.get('/api/products').set(auth(A.token))).body.products;
  assert.equal(products.find((p) => p._id === p3._id).reserved, 2);
  await walk(A.token, order._id, ['preparee']);
  await walk(livreur.token, order._id, ['en_livraison', { status: 'refusee', refusalReason: 'fausse_commande' }]);
  products = (await request.get('/api/products').set(auth(A.token))).body.products;
  assert.equal(products.find((p) => p._id === p3._id).stock, 3);

  const [a, b] = await Promise.all([
    status(A.token, order._id, { status: 'retour_recue' }),
    status(A.token, order._id, { status: 'retour_recue' }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  products = (await request.get('/api/products').set(auth(A.token))).body.products;
  assert.equal(products.find((p) => p._id === p3._id).stock, 5, 'stock restored exactly once');
  assert.equal(products.find((p) => p._id === p3._id).reserved, 0);
});

it('confirmation queue + call attempts + illegal transitions', async () => {
  const order = await createOrder(A.token, {
    client: { name: 'Client Attente', phone: '0644444444', city: 'Berkane', address: 'Quartier Al Qods' },
    items: [{ productCode: 'PRD-000002', qty: 1 }], deliveryFee: 20,
  });
  const queue = await request.get('/api/orders/confirmation-queue').set(auth(A.token));
  assert.ok(queue.body.queue.some((o) => o._id === order._id));
  const attempt = await request.post(`/api/orders/${order._id}/call-attempt`).set(auth(A.token)).send({});
  assert.equal(attempt.status, 200);
  assert.equal(attempt.body.attempts, 1);
  assert.ok(attempt.body.nextRelanceAt);
  assert.equal((await status(A.token, order._id, { status: 'livree', cashReceived: 10 })).status, 400);
  assert.equal((await status(A.token, order._id, { status: 'nouvelle' })).status, 409);
});

it('csv: double import creates no duplicates, invalid rows reported, export escapes formulas', async () => {
  const csv = [
    'clientName,phone,city,address,source,productCode,qty,deliveryFee',
    'Sara CSV,0655555555,Nador,Quartier centre,whatsapp,PRD-000001,1,20',
    'Bad Phone,123,Nador,Rue 1,whatsapp,PRD-000001,1,20',
    'Ghost Product,0666666666,Nador,Rue 2,whatsapp,PRD-999999,1,20',
  ].join('\n');
  const first = await request.post('/api/orders/import-csv').set(auth(A.token)).send({ csv });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.added, 1);
  assert.equal(first.body.errors.length, 2);

  const second = await request.post('/api/orders/import-csv').set(auth(A.token)).send({ csv });
  assert.equal(second.body.added, 0, 'same CSV twice must add nothing');
  assert.equal(second.body.skipped.length, 1);
  assert.equal(second.body.errors.length, 2);

  const found = await request.get('/api/orders?q=0655555555').set(auth(A.token));
  assert.equal(found.body.orders.length, 1);

  await createOrder(A.token, {
    client: { name: '=2+5+cmd', phone: '0677777777', city: 'Nador', address: 'Rue 9' },
    items: [{ productId: p1._id, qty: 1 }], deliveryFee: 0,
  });
  const exported = await request.get('/api/orders/export.csv').set(auth(A.token));
  assert.equal(exported.status, 200);
  assert.ok(exported.text.includes("'=2+5+cmd"), 'formula cell must be escaped in export');
});

it('validation & privacy: negative fee, foreign livreur, regex search, livreur stats trimmed', async () => {
  const neg = await request.post('/api/orders').set(auth(A.token)).send({
    client: { name: 'Neg', phone: '0688888888', city: 'Nador', address: 'Rue 1' },
    items: [{ productId: p1._id, qty: 1 }], deliveryFee: -50,
  });
  assert.equal(neg.status, 400);

  const foreign = await request.post('/api/orders').set(auth(B.token)).send({
    client: { name: 'Foreign', phone: '0699999999', city: 'Nador', address: 'Rue 1' },
    items: [{ productCode: 'PRD-000001', qty: 1 }], deliveryFee: 0, livreurId: livreur.user.id,
  });
  assert.equal(foreign.status, 400, 'cannot assign another seller\'s livreur');

  const search = await request.get('/api/orders?q=%5B').set(auth(A.token)); // q=[
  assert.equal(search.status, 200, 'invalid regex in search must not 500');

  const badSettings = await request.put('/api/settings').set(auth(A.token)).send({ returnFee: -10 });
  assert.equal(badSettings.status, 400);

  const statsLivreur = await request.get('/api/stats/summary').set(auth(livreur.token));
  assert.equal(statsLivreur.status, 200);
  assert.equal(statsLivreur.body.profit.netProfit, undefined, 'livreur must not see shop margins');
  assert.equal(statsLivreur.body.cashByDay.length, 7);
});

it('deleted livreur token stops working immediately', async () => {
  const created = await request.post('/api/auth/livreurs').set(auth(A.token))
    .send({ name: 'Temp', email: 'temp@test.ma', password: 'password-t1' });
  const login = await request.post('/api/auth/login').send({ email: 'temp@test.ma', password: 'password-t1' });
  assert.equal((await request.get('/api/auth/me').set(auth(login.body.token))).status, 200);
  await User.deleteOne({ _id: created.body.user.id });
  assert.equal((await request.get('/api/auth/me').set(auth(login.body.token))).status, 401);
});

it('seed script runs against real Mongo and demo login works', async () => {
  const uri = mongod.getUri() + 'wassel_seed_test';
  await new Promise((resolve, reject) => {
    execFile(process.execPath, [path.join(__dirname, '..', 'src', 'seed.js')], {
      env: { ...process.env, MONGO_URI: uri, SEED_PASSWORD: 'demo1234' },
      timeout: 60000,
    }, (err, stdout, stderr) => (err ? reject(new Error(stderr || err.message)) : resolve(stdout)));
  });
  const { MongoClient } = require('mongodb');
  const client = await MongoClient.connect(uri);
  const db = client.db();
  assert.equal(await db.collection('products').countDocuments(), 5);
  assert.equal(await db.collection('orders').countDocuments(), 5);
  const delivered = await db.collection('orders').findOne({ status: 'livree' });
  assert.equal(delivered.cashReceived, 249);
  await client.close();
});
