# Camera2 integration experiment: incomplete

This branch is a preparatory 0.4.0 build, not an auxiliary-camera implementation. The existing VisionCamera capture, reference overlay, recipes, save flow, and scene HDR experiment remain in use. The optional scan only reads characteristics: inclusion does not mean an ID can open under `com.rawpose.app`, produce a frame, or capture a photo. It is available only with `-PrawposeCamera2Experiment=true`, after camera permission and an explicit tap in the foreground. It checks public IDs, their advertised physical IDs, and candidates 0–15. It does not open any cameras.

VisionCamera 5.2.5 obtains its Android devices from CameraX `ProcessCameraProvider.availableCameraInfos`; `getCameraForId` searches the same collection. Its session consumes a `NativeCameraDevice` with a CameraX `CameraInfo`, so these interfaces do not expose an arbitrary Camera2 ID. The pinned implementation uses CameraX CameraPipe 1.7.0-rc02. In particular, the existence of a physical ID in Camera2 characteristics is not proof that VisionCamera can bind it.

The remaining implementation must provide a Camera2 preview view and same-ID JPEG capture through the existing comparison and recipe pipeline. It must confirm first frames and close callbacks under the official package, serialize the transition in both directions with bounded timeouts and stale callback guards, and keep switching blocked after a close timeout. Preview crop, sensor/display orientation, EXIF and output dimensions need device verification. Only successful sessions can become selectable; failures must return to VisionCamera without capturing from a different ID. Logical zoom behavior and physical switch points must be measured, not inferred from the probe. Flash, HDR and RAW must not be advertised for the new backend until implemented and verified.

RAW/DNG remains a separate milestone: preserve the original DNG, do not feed it into JPEG recipes, and investigate the probe's DNG orientation tag 9 before exposing it. Neither RAW editing nor 50 MP capture is included.

Build locally with Node 22, Java 21, Android SDK 36 and the Android build tools installed:

```sh
npm ci
npx expo prebuild --platform android --clean --no-install
cd android
./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a -PrawposeSceneHdrExperiment=true -PrawposeCamera2Experiment=true --no-daemon
```

The workflow produces `rawpose-test-arm64-v8a` when successful. A successful build does not establish hardware compatibility. For a future backend test, install the experiment under `com.rawpose.app`, grant camera permission, run the scan, then test individual IDs one at a time with preview, shutter, overlay framing, orientation, background/foreground, and return to main/front. Record opened, session configured, first-frame and closed events; treat an ID as unavailable if any stage fails. The current build can test the scan and existing camera only.
