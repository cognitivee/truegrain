import assert from 'node:assert/strict';
import test from 'node:test';

import {
  cameraAttempts,
  getRearLenses,
  neutralZoom,
  resolveLens,
} from '../src/utils/cameraLenses.ts';

const device = (id, type, position = 'back', isVirtualDevice = false) => ({
  id,
  type,
  position,
  isVirtualDevice,
});
const main = device('main', 'wide-angle');
const ultra = device('ultra', 'ultra-wide-angle');
const tele = device('tele', 'telephoto');
const front = device('selfie', 'wide-angle', 'front');
const logical = {
  ...device('logical', 'triple', 'back', true),
  physicalDevices: [ultra, main, tele],
};

test('only enumerated hardware lenses get physical labels and main wins the default', () => {
  const rear = getRearLenses([front, tele, logical, ultra, main], logical, new Set());
  assert.equal(rear.defaultDevice, main);
  assert.deepEqual(
    rear.options.map(({ device, label }) => [device.id, label]),
    [
      ['ultra', 'Ultrawide'],
      ['main', 'Main'],
      ['tele', 'Telephoto'],
    ],
  );
});

test('logical members and depth devices never become switches', () => {
  const rear = getRearLenses(
    [front, logical, device('tof', 'time-of-flight-depth')],
    logical,
    new Set(),
  );
  assert.deepEqual(rear.options, [{ device: logical, label: 'Rear auto' }]);
  assert.equal(resolveLens(rear, front, 'back', 'tele'), logical);
  const virtualRole = device('virtual-wide', 'wide-angle', 'back', true);
  assert.deepEqual(getRearLenses([virtualRole], virtualRole, new Set()).options, [
    { device: virtualRole, label: 'Rear auto' },
  ]);
});

test('selects a viable fallback when a lens disappears without silently choosing front', () => {
  const unavailable = new Set(['tele']);
  const rear = getRearLenses([main, logical, tele], logical, unavailable);
  assert.equal(resolveLens(rear, front, 'back', 'tele'), main);
  const noMain = getRearLenses([main, logical, tele], logical, new Set(['main']));
  assert.equal(resolveLens(noMain, front, 'back', 'main'), logical);
  assert.equal(
    resolveLens(getRearLenses([], undefined, unavailable), front, 'back', 'tele'),
    undefined,
  );
});

test('a front round trip preserves the rear selection and front absence is explicit', () => {
  const rear = getRearLenses([main, tele], main, new Set());
  assert.equal(resolveLens(rear, front, 'front', 'tele'), front);
  assert.equal(resolveLens(rear, front, 'back', 'tele'), tele);
  assert.equal(resolveLens(rear, undefined, 'front', 'tele'), undefined);
});

test('Android prefers its independently selectable default logical camera', () => {
  const rear = getRearLenses([main, ultra, tele, logical], logical, new Set(), 'android');
  assert.equal(rear.defaultDevice, logical);
  assert.deepEqual(
    rear.options.map(({ device }) => device.id),
    ['ultra', 'logical', 'main', 'tele'],
  );
  assert.deepEqual(
    rear.options.map(({ label }) => label),
    ['Rear 1', 'Rear 2', 'Rear 3', 'Rear 4'],
  );
  assert.equal(getRearLenses([main], logical, new Set(), 'android').defaultDevice, logical);
  assert.equal(getRearLenses([main, logical], logical, new Set(), 'ios').defaultDevice, main);
});

test('bounded attempts try the selected rear at both resolutions before other rear devices', () => {
  const rear = getRearLenses([main, tele, logical], logical, new Set(), 'android');
  assert.deepEqual(
    cameraAttempts(logical, rear, true).map(({ device, conservative }) => [
      device.id,
      conservative,
    ]),
    [
      ['logical', false],
      ['logical', true],
      ['main', false],
      ['main', true],
      ['tele', false],
      ['tele', true],
    ],
  );
  assert.deepEqual(cameraAttempts(undefined, rear, true), []);
  assert.deepEqual(
    cameraAttempts(front, rear, true).map(({ device }) => device.id),
    ['selfie', 'selfie'],
  );
  assert.deepEqual(cameraAttempts(logical, rear, true)[0], {
    device: logical,
    conservative: false,
  });
});

test('neutral zoom clamps to the new device range reset', () => {
  assert.equal(neutralZoom(0.5, 8), 1);
  assert.equal(neutralZoom(1.3, 8), 1.3);
  assert.equal(neutralZoom(0.4, 0.8), 0.8);
});
