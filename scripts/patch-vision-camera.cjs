/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root =
  process.env.RAWPOSE_VISION_CAMERA_ROOT ||
  path.join(__dirname, '..', 'node_modules', 'react-native-vision-camera');
const version = require(path.join(root, 'package.json')).version;
if (version !== '5.2.5')
  throw new Error(`RawPose patch requires VisionCamera 5.2.5, found ${version}`);
const digest = (s) => crypto.createHash('sha256').update(s).digest('hex');
const pending = [];
function patch(relative, originalHash, replacements) {
  const file = path.join(root, relative);
  const source = fs.readFileSync(file, 'utf8');
  let result = source;
  if (!source.includes('RAWPOSE_SCENE_HDR_PATCH')) {
    if (digest(source) !== originalHash)
      throw new Error(`Unexpected VisionCamera source: ${relative}`);
    for (const [before, after] of replacements) {
      if (result.split(before).length !== 2) throw new Error(`Patch anchor mismatch: ${relative}`);
      result = result.replace(before, after);
    }
    pending.push([file, result]);
  } else {
    let pristine = source;
    for (const [before, after] of [...replacements].reverse()) {
      if (pristine.split(after).length !== 2)
        throw new Error(`Modified VisionCamera patch: ${relative}`);
      pristine = pristine.replace(after, before);
    }
    if (digest(pristine) !== originalHash)
      throw new Error(`Modified VisionCamera source: ${relative}`);
  }
}
patch('android/build.gradle', 'fb84a7b9c0f936d76e2b8f589917e00d458259c4dec1d8ada69bc76d47457dbe', [
  [
    '    buildConfigField "boolean", "IS_NEW_ARCHITECTURE_ENABLED", isNewArchitectureEnabled().toString()',
    '    buildConfigField "boolean", "IS_NEW_ARCHITECTURE_ENABLED", isNewArchitectureEnabled().toString()\n    // RAWPOSE_SCENE_HDR_PATCH\n    buildConfigField "boolean", "RAWPOSE_SCENE_HDR_EXPERIMENT", (project.findProperty("rawposeSceneHdrExperiment") == "true").toString()',
  ],
]);
patch(
  'android/src/main/java/com/margelo/nitro/camera/hybrids/outputs/HybridPhotoOutput.kt',
  '125c6ca915c7157e42d9a205d55c5e2091dc4596e271385144d33f3eb1e98fcc',
  [
    [
      '  private var imageCapture: ImageCapture? = null',
      '  // RAWPOSE_SCENE_HDR_PATCH\n  private var sceneBinding = RawPoseSceneHdr.Binding(false, false, null)\n  private var imageCapture: ImageCapture? = null',
    ],
    [
      '    val imageCapture =\n      ImageCapture',
      '    var rawPoseBinding = RawPoseSceneHdr.Binding(false, false, null)\n    val imageCapture =\n      ImageCapture',
    ],
    [
      '          // Resolution\n          setResolutionSelector(resolutionSelector)',
      '          rawPoseBinding = RawPoseSceneHdr.configure(this)\n          // Resolution\n          setResolutionSelector(resolutionSelector)',
    ],
    [
      '      this.imageCapture = imageCapture\n      this.mirrorMode = mirrorMode',
      '      this.imageCapture = imageCapture\n      this.sceneBinding = rawPoseBinding\n      this.mirrorMode = mirrorMode',
    ],
    [
      '      Log.i(TAG, "Capturing Photo in-memory...")',
      '      RawPoseSceneHdr.checkCapture(imageCapture, sceneBinding)\n      Log.i(TAG, "Capturing Photo in-memory...")',
    ],
    [
      '      Log.i(TAG, "Capturing Photo to file...")',
      '      RawPoseSceneHdr.checkCapture(imageCapture, sceneBinding)\n      Log.i(TAG, "Capturing Photo to file...")',
    ],
  ],
);
const helper = path.join(
  root,
  'android/src/main/java/com/margelo/nitro/camera/hybrids/outputs/RawPoseSceneHdr.kt',
);
const contents = fs.readFileSync(
  path.join(__dirname, '..', 'patches/vision-camera-5.2.5/RawPoseSceneHdr.kt'),
);
if (fs.existsSync(helper) && !fs.readFileSync(helper).equals(contents))
  throw new Error('Existing RawPoseSceneHdr.kt differs; refusing to overwrite');
for (const [file, contents] of pending) fs.writeFileSync(file, contents);
fs.writeFileSync(helper, contents);
