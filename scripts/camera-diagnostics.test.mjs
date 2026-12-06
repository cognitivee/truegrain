import assert from 'node:assert/strict';
import test from 'node:test';

import { createCameraDiagnosticGate, diagnosticCameraId } from '../src/utils/cameraDiagnostics.ts';

test('keeps numeric camera IDs and redacts unknown or identifying values', () => {
  assert.equal(diagnosticCameraId('01'), '01');
  assert.equal(diagnosticCameraId(undefined), null);
  assert.equal(diagnosticCameraId(''), null);
  assert.equal(diagnosticCameraId('CameraInfo@1234'), null);
  assert.equal(diagnosticCameraId('usb:serial-number'), null);
  assert.equal(diagnosticCameraId('1234567890123'), null);
});

test('bounds snapshots across repeated configuration changes', () => {
  const allow = createCameraDiagnosticGate();
  for (let i = 0; i < 64; i++) assert.equal(allow(String(i), 'attempt'), true);
  assert.equal(allow('next', 'ready'), false);
});

test('limits each event per attempt and resets for a switch or retry', () => {
  const allow = createCameraDiagnosticGate();
  assert.equal(allow('rear-0', 'error'), true);
  assert.equal(allow('rear-0', 'error'), false);
  assert.equal(allow('rear-0', 'timeout'), true);
  assert.equal(allow('rear-0', 'timeout'), false);
  assert.equal(allow('front-0', 'error'), true);
  assert.equal(allow('rear-0', 'error'), true);
  assert.equal(allow('rear-1', 'error'), true);
});
