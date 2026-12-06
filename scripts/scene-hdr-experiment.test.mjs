import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveSceneTest } from '../src/utils/sceneHdrExperiment.ts';

test('the A/B experiment fails closed without the build flag or camera capability', () => {
  for (const requested of ['off', 'sdr', 'scene']) {
    assert.equal(resolveSceneTest(requested, false, true), 'off');
    assert.equal(resolveSceneTest(requested, true, false), 'off');
    assert.equal(resolveSceneTest(requested, false, false), 'off');
    assert.equal(resolveSceneTest(requested, true, true), requested);
  }
});
