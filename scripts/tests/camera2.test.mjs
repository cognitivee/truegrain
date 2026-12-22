import assert from 'node:assert/strict';
import test from 'node:test';

import {
  advanceCameraEvidence,
  camera2LensInventory,
  camera2LensLabel,
  selectCamera2,
} from '../../src/utils/camera2Inventory.ts';
import { createCameraOwnership } from '../../src/utils/cameraSession.ts';

const wide = {
  id: '0',
  position: 'back',
  public: true,
  isVirtualDevice: false,
  physicalIds: [],
  diagonalFov: 78,
};
const front = { ...wide, id: '1', position: 'front', diagonalFov: 83 };
const ultra = { ...wide, id: '2', public: false, diagonalFov: 106 };
const tele = { ...wide, id: '3', public: false, diagonalFov: 49 };
const logical = {
  ...wide,
  id: '4',
  public: false,
  isVirtualDevice: true,
  physicalIds: ['0', '2', '3'],
};

test('Edge 60 fixture prioritizes public rear and separates the three extra inputs', () => {
  const inputs = [front, wide, ultra, tele, logical];
  assert.equal(selectCamera2(inputs, 'back'), wide);
  assert.equal(selectCamera2(inputs, 'front'), front);
  assert.equal(selectCamera2(inputs, 'back', '2'), ultra);
  assert.deepEqual(camera2LensInventory(inputs, 'back', false), [wide]);
  assert.deepEqual(camera2LensInventory(inputs, 'back', true), [wide, ultra, tele, logical]);
});

test('a public logical input replaces its public physical member in the main selector', () => {
  const publicLogical = { ...logical, public: true };
  assert.deepEqual(camera2LensInventory([wide, publicLogical], 'back', false), [publicLogical]);
  assert.equal(selectCamera2([wide, publicLogical], 'back'), publicLogical);
  assert.equal(selectCamera2([front], 'back'), front);
  assert.equal(selectCamera2([], 'back'), undefined);
});

test('optical labels rely on reported field of view and use neutral labels when unavailable', () => {
  assert.equal(camera2LensLabel(ultra, 0), 'Ultrawide 1');
  assert.equal(camera2LensLabel(tele, 0), 'Telephoto 1');
  assert.equal(camera2LensLabel({ ...wide, diagonalFov: null, focalMm: 1.8 }, 0), 'Rear 1');
  assert.equal(camera2LensLabel(logical, 0), 'Rear 1 auto');
});

test('discovery, opening, preview and JPEG have separate monotonic evidence', () => {
  assert.equal(advanceCameraEvidence('metadata', 'opened'), 'opened');
  assert.equal(advanceCameraEvidence('opened', 'preview'), 'preview');
  assert.equal(advanceCameraEvidence('preview', 'jpeg'), 'jpeg');
  assert.equal(advanceCameraEvidence('jpeg', 'opened'), 'jpeg');
});

test('switching backends waits for physical closure and ignores a stale release', async () => {
  const arbiter = createCameraOwnership();
  const events = [];
  let confirmClosed;
  let enteredClose;
  const closed = new Promise((resolve) => {
    confirmClosed = resolve;
  });
  const closing = new Promise((resolve) => {
    enteredClose = resolve;
  });
  const releaseVision = await arbiter.run(() =>
    arbiter.acquire(async () => {
      events.push('vision closing');
      enteredClose();
      await closed;
      events.push('vision closed');
    }),
  );
  const next = arbiter.run(async () => {
    const releaseCamera2 = await arbiter.acquire(async () => {
      events.push('camera2 closed');
    });
    events.push('camera2 opened');
    return releaseCamera2;
  });
  await closing;
  assert.deepEqual(events, ['vision closing']);
  confirmClosed();
  const releaseCamera2 = await next;
  await arbiter.run(releaseVision);
  assert.deepEqual(events, ['vision closing', 'vision closed', 'camera2 opened']);
  await arbiter.run(releaseCamera2);
  assert.equal(events.at(-1), 'camera2 closed');
});

test('a close timeout holds ownership until a later confirmation', async () => {
  const arbiter = createCameraOwnership();
  let closed = false;
  let opens = 0;
  const release = await arbiter.run(() =>
    arbiter.acquire(async () => {
      if (!closed) throw new Error('no onClosed');
    }),
  );
  const take = () =>
    arbiter.run(async () => {
      await arbiter.acquire(async () => {});
      opens++;
    });
  await assert.rejects(arbiter.run(release), /no onClosed/);
  await assert.rejects(take(), /no onClosed/);
  assert.equal(opens, 0);
  closed = true;
  await take();
  assert.equal(opens, 1);
});
