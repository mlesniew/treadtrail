const test = require('node:test');
const assert = require('node:assert');
const Ftms = require('../ftms.js');

const view = hex => new DataView(new Uint8Array(hex.split(' ').map(h => parseInt(h, 16))).buffer);

// Notifications captured from a Domyos Run500.
test('should parse speed, distance, incline, energy and elapsed', () => {
  const d = Ftms.parseTreadmillData(view('8c 05 90 01 14 00 00 1e 00 11 00 03 00 b8 01 07 00 22 00'));
  assert.ok(Math.abs(d.speed - 4 / 3.6) < 1e-9);
  assert.strictEqual(d.distance, 20);
  assert.ok(Math.abs(d.incline - 3) < 1e-9);
  assert.strictEqual(d.kcal, 3);
  assert.strictEqual(d.elapsed, 34);
});

test('should parse a stopped treadmill', () => {
  const d = Ftms.parseTreadmillData(view('8c 05 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00'));
  assert.strictEqual(d.speed, 0);
});

test('should skip fields when speed flag is "more data"', () => {
  // flags 0x0005: no speed, total distance present
  const d = Ftms.parseTreadmillData(view('05 00 2c 01 00'));
  assert.strictEqual(d.speed, null);
  assert.strictEqual(d.distance, 300);
});

test('should encode incline in tenths of a percent', () => {
  assert.deepStrictEqual([...Ftms.encodeIncline(2)], [0x03, 0x14, 0x00]);
  assert.deepStrictEqual([...Ftms.encodeIncline(0)], [0x03, 0x00, 0x00]);
});

test('should clamp incline to the Run500 range', () => {
  assert.strictEqual(Ftms.clampIncline(-3), 0);
  assert.strictEqual(Ftms.clampIncline(12), 10);
  assert.strictEqual(Ftms.clampIncline(2.3), 2.5);
});
