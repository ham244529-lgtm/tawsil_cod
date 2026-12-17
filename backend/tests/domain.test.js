'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  assertTransition, cashReport, riskScore, profitReport, ledgerBalances,
  isValidMoroccanPhone, normalizePhone, parseCsv, toCsv,
} = require('../src/utils/domain');

test('cash: recette 269 + 149 = 418, commission 40, à remettre 378', () => {
  const orders = [
    { status: 'livree', cashReceived: 269 },
    { status: 'livree', cashReceived: 149 },
    { status: 'refusee', cashReceived: null },
  ];
  const r = cashReport(orders, 20);
  assert.equal(r.collected, 418);
  assert.equal(r.commission, 40);
  assert.equal(r.toReturn, 378);
  assert.equal(r.deliveredCount, 2);
  assert.equal(r.returnsToBringBack, 1);
});

test('status: happy path nouvelle → livrée', () => {
  assert.equal(assertTransition('nouvelle', 'confirmee'), true);
  assert.equal(assertTransition('confirmee', 'preparee'), true);
  assert.equal(assertTransition('preparee', 'en_livraison'), true);
  assert.equal(assertTransition('en_livraison', 'livree'), true);
  assert.equal(assertTransition('en_livraison', 'refusee'), true);
  assert.equal(assertTransition('refusee', 'retour_recue'), true);
});

test('status: duplicate step is 409 (cash never doubles)', () => {
  assert.throws(() => assertTransition('livree', 'livree'), (e) => e.status === 409);
  assert.throws(() => assertTransition('en_livraison', 'en_livraison'), (e) => e.status === 409);
});

test('status: no going backwards is 400', () => {
  assert.throws(() => assertTransition('livree', 'en_livraison'), (e) => e.status === 400);
  assert.throws(() => assertTransition('nouvelle', 'livree'), (e) => e.status === 400);
  assert.throws(() => assertTransition('preparee', 'confirmee'), (e) => e.status === 400);
});

test('phone: Moroccan mobile validation + normalization', () => {
  assert.equal(isValidMoroccanPhone('0600000001'), true);
  assert.equal(isValidMoroccanPhone('0712345678'), true);
  assert.equal(isValidMoroccanPhone('+212 6 12 34 56 78'), true);
  assert.equal(normalizePhone('+212612345678'), '0612345678');
  assert.equal(isValidMoroccanPhone('06123'), false);
  assert.equal(isValidMoroccanPhone('0512345678'), false);
  assert.equal(isValidMoroccanPhone('1111111111'), false);
});

test('risk: fake-order signals accumulate, loyal client reduces', () => {
  const bad = riskScore({
    phone: '123', address: 'ici', total: 600,
    duplicateActive: true, pastRefusals: 2,
  });
  assert.equal(bad.level, 'eleve');
  assert.ok(bad.score >= 50);
  assert.ok(bad.reasons.length >= 4);

  const good = riskScore({
    phone: '0612345678', address: 'Quartier centre, rue 12, près du marché',
    landmark: 'près du marché', total: 249, pastDelivered: 2,
  });
  assert.equal(good.level, 'faible');
  assert.equal(good.score, 0);
});

test('profit: net = collected − cost − ads − returns − COD fee − commission', () => {
  const orders = [
    { status: 'livree', cashReceived: 269, items: [{ qty: 1, unitCost: 120 }] },
    { status: 'livree', cashReceived: 149, items: [{ qty: 1, unitCost: 60 }] },
    { status: 'refusee', cashReceived: null, items: [{ qty: 1, unitCost: 120 }] },
  ];
  const p = profitReport(orders, {
    adCostPerOrder: 30, returnFee: 25, codFeePercent: 0, commissionPerDelivery: 20,
  });
  assert.equal(p.collected, 418);
  assert.equal(p.productCost, 180);
  assert.equal(p.adCost, 90);
  assert.equal(p.returnFees, 25);
  assert.equal(p.commission, 40);
  assert.equal(p.netProfit, 418 - 180 - 90 - 25 - 40);
  assert.equal(p.deliveryRate, 66.7);
});

test('csv: round-trip with quoted commas', () => {
  const csv = toCsv(
    [{ clientName: 'Yassine, B.', phone: '0600000001', city: 'Nador' }],
    ['clientName', 'phone', 'city']
  );
  const rows = parseCsv(csv);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].clientName, 'Yassine, B.');
  assert.equal(rows[0].phone, '0600000001');
});

test('cash: mission scenario 269 + 249 = 518, commission 40, net 478', () => {
  const r = cashReport([
    { status: 'livree', cashReceived: 269 },
    { status: 'livree', cashReceived: 249 },
  ], 20);
  assert.equal(r.collected, 518);
  assert.equal(r.commission, 40);
  assert.equal(r.toReturn, 478);
});

test('csv export: spreadsheet formula injection is neutralized', () => {
  const { toCsv: tc } = require('../src/utils/domain');
  const csv = tc([{ clientName: '=2+5+cmd', phone: '+212612345678', city: '@Nador', total: -5 }],
    ['clientName', 'phone', 'city', 'total']);
  assert.ok(csv.includes("'=2+5+cmd"), csv);
  assert.ok(csv.includes("'+212612345678"), csv);
  assert.ok(csv.includes("'@Nador"), csv);
  assert.ok(csv.includes(',-5'), 'plain negative numbers stay numeric');
});

test('csv import: BOM and semicolon delimiter (French Excel) parse', () => {
  const rows = parseCsv('\uFEFFclientName;phone;city\nSara;0612345678;Oujda');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].clientName, 'Sara');
  assert.equal(rows[0].city, 'Oujda');
});

test('csv fingerprint: stable for same row, different for different row', () => {
  const { importFingerprint } = require('../src/utils/domain');
  const a = importFingerprint(['0612345678', 'PRD-000001', 1, 'Sara', 'Oujda', 20]);
  const b = importFingerprint(['0612345678', 'prd-000001', '1', ' sara ', 'oujda', '20']);
  const c = importFingerprint(['0612345678', 'PRD-000001', 2, 'Sara', 'Oujda', 20]);
  assert.equal(a, b);
  assert.notEqual(a, c);
});


test('ledger balances: 269 + 249 = 518, commission 40, due 478, handover settles', () => {
  const entries = [
    { type: 'cod_expected', amount: 269 }, { type: 'cash_collected', amount: 269 },
    { type: 'commission', amount: 20 }, { type: 'seller_due', amount: 249 },
    { type: 'cod_expected', amount: 249 }, { type: 'cash_collected', amount: 249 },
    { type: 'commission', amount: 20 }, { type: 'seller_due', amount: 229 },
    { type: 'cash_handover', amount: 478 },
  ];
  let bal = ledgerBalances(entries);
  assert.equal(bal.expected, 518);
  assert.equal(bal.collected, 518);
  assert.equal(bal.commissions, 40);
  assert.equal(bal.sellerDue, 478);
  assert.equal(bal.reported, 478);
  assert.equal(bal.outstanding, 478, 'reported is not confirmed');
  bal = ledgerBalances([...entries,
    { type: 'settlement_recorded', amount: 460, meta: { kind: 'handover_confirm' } },
    { type: 'discrepancy', amount: -18 },
    { type: 'correction', amount: -18, meta: { appliesTo: 'seller_due' } },
  ]);
  assert.equal(bal.sellerDue, 460);
  assert.equal(bal.confirmedHandovers, 460);
  assert.equal(bal.outstanding, 0);
  // Refused parcel: expectation reversed, seller due untouched.
  bal = ledgerBalances([
    { type: 'cod_expected', amount: 300 },
    { type: 'correction', amount: -300, meta: { appliesTo: 'cod_expected' } },
  ]);
  assert.equal(bal.expected, 0);
  assert.equal(bal.sellerDue, 0);
});
