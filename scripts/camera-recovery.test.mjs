import assert from 'node:assert/strict';
import test from 'node:test';
import { createCameraRecovery } from '../src/utils/cameraRecovery.ts';

function setup() {
  let callback;
  let fires = 0;
  const recovery = createCameraRecovery(
    (fn) => {
      callback = fn;
      return 1;
    },
    () => {},
  );
  const update = (key, eligible = true, configured = false, started = false) =>
    recovery.update({ key, eligible, configured, started });
  const arm = (key) =>
    recovery.arm(key, () => {
      fires++;
    });
  return { recovery, update, arm, fire: () => callback(), count: () => fires };
}

test('ready callbacks cancel a queued timeout before React commits', () => {
  const t = setup();
  t.update('a');
  assert.equal(t.arm('a'), true);
  t.recovery.event('a', 'configured');
  assert.equal(t.recovery.event('a', 'started'), true);
  t.fire();
  assert.equal(t.count(), 0);
  t.recovery.event('a', 'stopped');
  assert.equal(t.arm('a'), false);
});

test('stale callbacks and cancelled timers cannot affect a new generation', () => {
  const t = setup();
  t.update('a');
  t.arm('a');
  t.update('b');
  t.recovery.event('a', 'configured');
  t.recovery.event('a', 'started');
  t.fire();
  assert.equal(t.count(), 0);
  assert.equal(t.arm('b'), true);
  t.fire();
  assert.equal(t.count(), 1);
});

test('pause, explicit cancellation and readiness invalidate queued work', () => {
  for (const invalidate of [
    (t) => t.update('a', false),
    (t) => t.recovery.cancel(),
    (t) => t.update('a', true, true, true),
  ]) {
    const t = setup();
    t.update('a');
    t.arm('a');
    invalidate(t);
    t.fire();
    assert.equal(t.count(), 0);
  }
});
