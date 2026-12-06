import assert from 'node:assert/strict';
import test from 'node:test';
import { camera2CaptureIsValid } from '../src/utils/camera2Capture.ts';

test('Camera2 capture requires the selected ID and a nonempty local JPEG geometry', () => {
  const capture = {
    uri: 'file:///cache/photo.jpg',
    cameraId: '3',
    width: 3000,
    height: 4000,
    bytes: 100,
  };
  assert.equal(camera2CaptureIsValid(capture, '3'), true);
  for (const invalid of [
    { ...capture, cameraId: '2' },
    { ...capture, uri: 'content://photo' },
    { ...capture, width: 0 },
    { ...capture, height: NaN },
    { ...capture, bytes: 0 },
  ])
    assert.equal(camera2CaptureIsValid(invalid, '3'), false);
});
