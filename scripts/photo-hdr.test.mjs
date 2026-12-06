import assert from 'node:assert/strict';
import test from 'node:test';
import { photoHdrSupport, shouldRequestPhotoHdr } from '../src/utils/photoHdr.ts';

test('photo HDR is routed only when advertised, requested and not in SDR fallback', () => {
  assert.equal(photoHdrSupport(undefined), 'unknown');
  assert.equal(photoHdrSupport(false), 'unsupported');
  assert.equal(photoHdrSupport(true), 'supported');
  for (const requested of [false, true]) {
    for (const conservative of [false, true]) {
      for (const advertised of [undefined, false, true]) {
        assert.equal(
          shouldRequestPhotoHdr(requested, conservative, advertised),
          requested && !conservative && advertised === true,
        );
      }
    }
  }
});
