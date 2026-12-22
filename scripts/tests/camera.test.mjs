import assert from 'node:assert/strict';
import test from 'node:test';

import { cameraErrorReason, diagnosticCameraId } from '../../src/utils/cameraDiagnostics.ts';
import {
  getCameraLenses,
  getZoomBounds,
  selectCamera,
  selectResolution,
} from '../../src/utils/cameraLenses.ts';
import {
  createCameraQueue,
  createSessionToken,
  initialSession,
  releaseCameraSession,
  sessionPhase,
  updateCameraSession,
} from '../../src/utils/cameraSession.ts';
import {
  normalizeReferenceOffset,
  projectReference,
  referenceOffsetToPixels,
  snapshotReference,
} from '../../src/utils/comparisonGeometry.ts';
import { photoHdrStatus } from '../../src/utils/photoHdr.ts';

const rear = { id: '0', position: 'back', type: 'wide-angle', isVirtualDevice: false };
const front = { id: '1', position: 'front', type: 'wide-angle', isVirtualDevice: false };
const ultra = { ...rear, id: '2', type: 'ultra-wide-angle' };
const tele = { ...rear, id: '3', type: 'telephoto' };

test('Edge 60 regression selects the rear camera even when front is listed first', () => {
  const lenses = getCameraLenses([front, rear], front);
  assert.equal(selectCamera(lenses, 'back'), rear);
  assert.deepEqual(lenses.rear, [rear]);
  assert.equal(selectCamera(lenses, 'front'), front);
  assert.equal(selectCamera(lenses, 'back', '2'), rear);
  assert.deepEqual(getZoomBounds(1, 10), { min: 1, max: 10, neutral: 1 });
  assert.deepEqual(
    photoHdrStatus(false, false, null, true, {
      sceneHdr: true,
      extensionHdr: false,
      jpegR: false,
    }),
    { label: 'Scene HDR', status: 'Unavailable in app', canToggle: false },
  );
});

test('single camera, no camera and independently exposed rear inputs', () => {
  assert.equal(selectCamera(getCameraLenses([rear]), 'front'), rear);
  assert.equal(selectCamera(getCameraLenses([front]), 'back'), front);
  assert.equal(selectCamera(getCameraLenses([]), 'back'), undefined);
  const inputs = getCameraLenses([ultra, tele, front, rear]);
  assert.equal(inputs.defaultRear, rear);
  assert.equal(selectCamera(inputs, 'back', '3'), tele);
  assert.equal(selectCamera(inputs, 'front', '3'), front);
  assert.equal(selectCamera(inputs, 'back', '3'), tele);
});

test('logical rear input never expands physical members into selectable inputs', () => {
  const logical = {
    ...rear,
    id: 'logical',
    isVirtualDevice: true,
    type: 'triple',
    physicalDevices: [ultra, rear, tele],
  };
  const depth = { ...rear, id: '4', type: 'time-of-flight-depth' };
  const lenses = getCameraLenses([depth, front, logical]);
  assert.equal(selectCamera(lenses, 'back', ultra.id), logical);
  assert.deepEqual(lenses.rear, [logical]);
  assert.deepEqual(getCameraLenses([logical, ultra]).rear, [logical, ultra]);
});

test('zoom uses validated per-camera ranges', () => {
  assert.deepEqual(getZoomBounds(0.65, 30), { min: 0.65, max: 30, neutral: 1 });
  assert.deepEqual(getZoomBounds(2, 2), { min: 2, max: 2, neutral: 2 });
  for (const bounds of [
    [0, 0],
    [2, 1],
    [NaN, 5],
    [1, Infinity],
  ]) {
    assert.equal(getZoomBounds(...bounds), undefined);
  }
});

test('resolution recovery chooses an advertised size and supports an empty inventory', () => {
  const sizes = [
    { width: 8000, height: 6000 },
    { width: 1600, height: 1200 },
    { width: 4000, height: 3000 },
  ];
  assert.equal(selectResolution(sizes, 12_000_000), sizes[2]);
  assert.equal(selectResolution(sizes, 4_000_000), sizes[1]);
  assert.equal(selectResolution(sizes, 1000), sizes[1]);
  assert.equal(selectResolution([], 4_000_000), undefined);
});

test('HDR advertising, requesting and negotiation are separate states', () => {
  assert.deepEqual(photoHdrStatus(false, true, null, true), {
    label: 'HDR',
    status: 'N/A',
    canToggle: false,
  });
  assert.equal(photoHdrStatus(true, true, null, true).status, 'Applying…');
  assert.equal(photoHdrStatus(true, true, false, true).status, 'Inactive');
  assert.equal(photoHdrStatus(true, true, true, true).status, 'Configured');
  assert.equal(
    photoHdrStatus(false, false, null, true, { sceneHdr: false, extensionHdr: true, jpegR: true })
      .label,
    'HDR extension / JPEG_R',
  );
});

test('opening alone cannot enable capture and interrupted previews require another frame', () => {
  let state = updateCameraSession(initialSession, 'configured');
  assert.equal(sessionPhase(state), 'opening');
  state = updateCameraSession(state, 'opened');
  assert.equal(sessionPhase(state), 'preview');
  state = updateCameraSession(state, 'first-frame');
  assert.equal(sessionPhase(state), 'streaming');
  state = updateCameraSession(state, 'closed');
  state = updateCameraSession(state, 'opened');
  assert.equal(sessionPhase(state), 'preview');
  state = updateCameraSession(state, 'first-frame');
  state = updateCameraSession(state, 'preview-stopped');
  assert.equal(sessionPhase(state), 'preview');
});

test('rapid switching drops a superseded input and completes teardown before the next bind', async () => {
  const operations = [];
  const queue = createCameraQueue();
  const superseded = createSessionToken();
  const session = {
    stop: async () => {
      operations.push('stop');
    },
    configure: async (inputs) => {
      assert.deepEqual(inputs, []);
      operations.push('unbind');
    },
    dispose: () => {
      operations.push('dispose');
    },
  };
  const release = queue(() => releaseCameraSession(session));
  const intermediate = queue(async () => {
    if (superseded.isCurrent()) operations.push('front');
  });
  superseded.invalidate();
  const latest = queue(async () => operations.push('rear'));
  await Promise.all([release, intermediate, latest]);
  assert.deepEqual(operations, ['stop', 'unbind', 'dispose', 'rear']);
  assert.equal(superseded.isCurrent(), false);
});

test('a failed stop still unbinds and disposes without blocking a later session', async () => {
  const queue = createCameraQueue();
  const operations = [];
  const release = queue(() =>
    releaseCameraSession({
      stop: async () => {
        throw new Error('stop failed');
      },
      configure: async () => {
        operations.push('unbind');
      },
      dispose: () => {
        operations.push('dispose');
      },
    }),
  );
  await assert.rejects(release, /stop failed/);
  await queue(async () => operations.push('retry'));
  assert.deepEqual(operations, ['unbind', 'dispose', 'retry']);
});

test('capture snapshots reference placement while the live transform persists independently', () => {
  const live = { translateX: 0.25, translateY: -0.25, scale: 1.4, rotation: 0.2 };
  const viewport = { width: 300, height: 600 };
  const capture = snapshotReference(live, true, viewport);
  live.translateX = 0;
  viewport.width = 320;
  assert.equal(capture.referenceMirrored, true);
  assert.deepEqual(capture.referenceTransform, {
    translateX: 0.25,
    translateY: -0.25,
    scale: 1.4,
    rotation: 0.2,
  });
  assert.deepEqual(
    projectReference(capture.referenceTransform, capture.referenceViewport, {
      width: 400,
      height: 400,
    }),
    {
      width: 200,
      height: 400,
      left: 100,
      top: 0,
      translateX: 50,
      translateY: -100,
    },
  );
  assert.equal(
    snapshotReference(live, false, { width: 0, height: 0 }).referenceViewport,
    undefined,
  );
});

test('diagnostic classification cannot return private paths or vendor identifiers', () => {
  assert.equal(diagnosticCameraId('0'), '0');
  assert.equal(diagnosticCameraId('vendor:private-id'), null);
  assert.equal(cameraErrorReason(new Error('Cannot bind at /private/path.jpeg')), 'configuration');
  assert.equal(cameraErrorReason(new Error('data at /private/path.jpeg')), 'camera-error');
});

test('reference placement remains proportional when switching cameras changes the preview height', () => {
  const offset = normalizeReferenceOffset(144, 576);
  assert.equal(offset, 0.25);
  assert.equal(referenceOffsetToPixels(offset, 576), 144);
  assert.equal(referenceOffsetToPixels(offset, 720), 180);
  assert.equal(normalizeReferenceOffset(0, 0), 0);
});
