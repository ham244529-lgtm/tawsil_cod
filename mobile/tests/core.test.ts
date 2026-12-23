/**
 * Unit tests for the pure core (queue, api client, money).
 * Run: npm test  (tsc -> CommonJS in .test-build, node --test, cleanup)
 * No React Native imports here on purpose.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ActionQueue, QueuedAction, statusKey } from '../src/queue';
import { ApiClient, ApiError, normalizeBaseUrl } from '../src/api';
import { formatMAD, parseMAD, toReturn } from '../src/money';

function memoryStore() {
  let saved: QueuedAction[] = [];
  return {
    store: {
      load: async () => JSON.parse(JSON.stringify(saved)),
      save: async (a: QueuedAction[]) => { saved = JSON.parse(JSON.stringify(a)); },
    },
    dump: () => saved,
  };
}

const delivered = {
  key: statusKey('order-status', 'o1', 'livree'),
  kind: 'order-status', label: 'Livrée WSL-1',
  method: 'POST', path: '/orders/o1/status',
  body: { status: 'livree', cashReceived: 269 },
};

test('queue: enqueue dedupes by idempotency key (double scan)', async () => {
  const { store } = memoryStore();
  const q = new ActionQueue(store);
  await q.init();
  const first = await q.enqueue(delivered);
  const second = await q.enqueue(delivered);
  assert.equal(first.duplicate, false);
  assert.equal(second.duplicate, true);
  assert.equal(q.list().length, 1);
  assert.equal(q.pendingCount(), 1);
});

test('queue: sync success removes actions in order', async () => {
  const { store, dump } = memoryStore();
  const q = new ActionQueue(store);
  await q.init();
  await q.enqueue(delivered);
  await q.enqueue({ ...delivered, key: 'k2', label: 'Remise', path: '/finance/handovers', body: { amount: 478 } });
  const sent: string[] = [];
  const report = await q.sync(async (a) => { sent.push(a.key); return { ok: true }; });
  assert.deepEqual(sent, [delivered.key, 'k2']);
  assert.equal(report.sent, 2);
  assert.equal(q.list().length, 0);
  assert.equal(dump().length, 0);
});

test('queue: 409 conflict is kept, marked, never auto-retried', async () => {
  const { store } = memoryStore();
  const q = new ActionQueue(store);
  await q.init();
  await q.enqueue(delivered);
  let calls = 0;
  const conflict = async () => {
    calls += 1;
    throw new ApiError(409, 'Déjà « Livrée » — scan en double bloqué.', { order: { status: 'livree' } });
  };
  const report = await q.sync(conflict);
  assert.equal(report.conflicts, 1);
  assert.equal(q.list()[0].status, 'conflict');
  assert.match(q.list()[0].error || '', /double bloqué/);
  assert.equal(q.list()[0].serverState.order.status, 'livree');
  // Second sync must not resend a conflict (cash never double-posted).
  await q.sync(conflict);
  assert.equal(calls, 1);
  // Manual requeue is the only way back.
  await q.requeue(delivered.key);
  assert.equal(q.list()[0].status, 'pending');
});

test('queue: network error stops sync, keeps order, later retry succeeds', async () => {
  const { store } = memoryStore();
  const q = new ActionQueue(store);
  await q.init();
  await q.enqueue(delivered);
  await q.enqueue({ ...delivered, key: 'k2', label: 'Remise', path: '/finance/handovers', body: { amount: 478 } });
  const offline = async () => { throw new ApiError(0, 'Connexion impossible.'); };
  const report = await q.sync(offline);
  assert.equal(report.stoppedOffline, true);
  assert.equal(report.sent, 0);
  assert.equal(q.pendingCount(), 2);
  const sent: string[] = [];
  await q.sync(async (a) => { sent.push(a.key); });
  assert.deepEqual(sent, [delivered.key, 'k2']);
  assert.equal(q.list().length, 0);
});

test('queue: other 4xx -> failed, kept visible, next actions still sync', async () => {
  const { store } = memoryStore();
  const q = new ActionQueue(store);
  await q.init();
  await q.enqueue({ ...delivered, key: 'bad', body: { status: 'livree' } });
  await q.enqueue({ ...delivered, key: 'good' });
  const report = await q.sync(async (a) => {
    if (a.key === 'bad') throw new ApiError(400, 'Cash reçu requis.');
    return { ok: true };
  });
  assert.equal(report.failed, 1);
  assert.equal(report.sent, 1);
  assert.equal(q.list().length, 1);
  assert.equal(q.list()[0].status, 'failed');
});

test('queue: persists across restarts', async () => {
  const { store } = memoryStore();
  const q1 = new ActionQueue(store);
  await q1.init();
  await q1.enqueue(delivered);
  const q2 = new ActionQueue(store);
  await q2.init();
  assert.equal(q2.list().length, 1);
  assert.equal(q2.list()[0].key, delivered.key);
});

test('api: normalizeBaseUrl strips /api and trailing slash', () => {
  assert.equal(normalizeBaseUrl('http://192.168.1.20:4000/'), 'http://192.168.1.20:4000');
  assert.equal(normalizeBaseUrl('http://192.168.1.20:4000/api'), 'http://192.168.1.20:4000');
  assert.equal(normalizeBaseUrl('https://wassel.ma/api/v1/'), 'https://wassel.ma');
});

test('api: sends auth + idempotency headers, maps errors', async () => {
  const seen: any[] = [];
  const client = new ApiClient({
    getBaseUrl: () => 'http://10.0.2.2:4000',
    getToken: () => 'tok123',
    fetchFn: (async (url: string, init: any) => {
      seen.push({ url, init });
      return {
        ok: false, status: 409,
        json: async () => ({ error: 'Déjà livrée.' }),
      };
    }) as any,
  });
  await assert.rejects(
    client.post('/orders/o1/status', { status: 'livree', cashReceived: 269 }, 'mob:k1'),
    (err: any) => err instanceof ApiError && err.status === 409 && err.isConflict);
  assert.equal(seen[0].url, 'http://10.0.2.2:4000/api/orders/o1/status');
  assert.equal(seen[0].init.headers.Authorization, 'Bearer tok123');
  assert.equal(seen[0].init.headers['Idempotency-Key'], 'mob:k1');
  assert.equal(JSON.parse(seen[0].init.body).cashReceived, 269);
});

test('api: network failure -> ApiError status 0, 401 callback fires', async () => {
  const offline = new ApiClient({
    getBaseUrl: () => 'http://192.168.1.20:4000',
    getToken: () => null,
    fetchFn: (async () => { throw new Error('Network request failed'); }) as any,
  });
  await assert.rejects(offline.get('/orders'),
    (err: any) => err instanceof ApiError && err.isNetwork);

  let unauthorized = 0;
  const expired = new ApiClient({
    getBaseUrl: () => 'http://10.0.2.2:4000',
    getToken: () => 'old',
    onUnauthorized: () => { unauthorized += 1; },
    fetchFn: (async () => ({
      ok: false, status: 401, json: async () => ({ error: 'Session expirée.' }),
    })) as any,
  });
  await assert.rejects(expired.get('/auth/me'));
  assert.equal(unauthorized, 1);
});

test('money: format, parse, toReturn (518 - 40 = 478)', () => {
  assert.equal(formatMAD(518), '518 MAD');
  assert.equal(formatMAD(1234.5), '1 234,50 MAD');
  assert.equal(formatMAD(0), '0 MAD');
  assert.equal(parseMAD('269'), 269);
  assert.equal(parseMAD('269,50'), 269.5);
  assert.equal(parseMAD(' 249.00 '), 249);
  assert.ok(Number.isNaN(parseMAD('abc')));
  assert.ok(Number.isNaN(parseMAD('-5')));
  assert.equal(toReturn(518, 40), 478);
  assert.equal(toReturn(269 + 249, 20 + 20), 478);
});
