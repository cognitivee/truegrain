import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';

test('VisionCamera patch is repeatable and rejects altered source', () => {
  const source = path.resolve('node_modules/react-native-vision-camera');
  const cache = path.resolve('node_modules/.cache');
  fs.mkdirSync(cache, { recursive: true });
  const fixture = fs.mkdtempSync(path.join(cache, 'rawpose-patch-test-'));
  const files = [
    'package.json',
    'android/build.gradle',
    'android/src/main/java/com/margelo/nitro/camera/hybrids/outputs/HybridPhotoOutput.kt',
    'android/src/main/java/com/margelo/nitro/camera/hybrids/outputs/RawPoseSceneHdr.kt',
  ];
  for (const file of files) {
    const destination = path.join(fixture, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(source, file), destination);
  }
  const require = createRequire(import.meta.url);
  const script = require.resolve('./patch-vision-camera.cjs');
  const run = () => {
    const original = process.env.RAWPOSE_VISION_CAMERA_ROOT;
    process.env.RAWPOSE_VISION_CAMERA_ROOT = fixture;
    delete require.cache[script];
    try {
      require(script);
    } finally {
      if (original === undefined) delete process.env.RAWPOSE_VISION_CAMERA_ROOT;
      else process.env.RAWPOSE_VISION_CAMERA_ROOT = original;
    }
  };
  run();
  run();
  fs.appendFileSync(path.join(fixture, 'android/build.gradle'), '\n// unexpected modification\n');
  assert.throws(run, /Modified VisionCamera source/);
});
