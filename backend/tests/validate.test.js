'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const v = require('../src/utils/validate');

test('validate: object-shaped input (NoSQL injection shape) is rejected', () => {
  assert.throws(() => v.str({ $ne: null }, { required: true }), (e) => e.status === 400);
  assert.throws(() => v.num({ $gt: 0 }, {}), (e) => e.status === 400);
  assert.throws(() => v.email({ $ne: null }), (e) => e.status === 400);
});

test('validate: money bounds and integer quantities', () => {
  assert.equal(v.num('249.555', {}), 249.56);
  assert.throws(() => v.num(-1, {}), (e) => e.status === 400);
  assert.throws(() => v.num('abc', {}), (e) => e.status === 400);
  assert.throws(() => v.int(1.5, {}), (e) => e.status === 400);
  assert.equal(v.int('3', {}), 3);
});

test('validate: email, password length, objectId, regex escape, dates', () => {
  assert.equal(v.email('  Demo@Wassel.MA '), 'demo@wassel.ma');
  assert.throws(() => v.email('not-an-email'), (e) => e.status === 400);
  assert.throws(() => v.password('short'), (e) => e.status === 400);
  assert.throws(() => v.password('x'.repeat(80)), (e) => e.status === 400);
  assert.equal(v.objectId('a'.repeat(24)), 'a'.repeat(24));
  assert.throws(() => v.objectId('../../etc'), (e) => e.status === 400);
  assert.equal(v.escapeRegExp('a[b].*'), 'a\\[b\\]\\.\\*');
  assert.equal(v.dateStr('2026-12-17'), '2026-12-17');
  assert.throws(() => v.dateStr('2026-02-30'), (e) => e.status === 400);
});
