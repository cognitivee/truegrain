# RawPose

[English](README.md) · [Español](README.es.md) · [中文](README.zh.md) · [Português](README.pt.md)

An offline camera app that overlays a translucent reference image on top of your live camera preview so you can align poses and framing before taking a shot. Everything runs locally on your device—no accounts, no cloud, and no uploads.

RawPose takes its name from an unretouched look, not the RAW file format. Original keeps the camera output without applying skin smoothing in the app; the device may still process the image.

[Historical Android releases](https://github.com/cognitivee/truegrain/releases)

## Screenshots

<p align="center">
  <img src="docs/screenshots/import.png" width="30%" alt="Reference library" />
  <img src="docs/screenshots/camera.png" width="30%" alt="Live camera" />
  <img src="docs/screenshots/compare.png" width="30%" alt="Comparison" />
</p>

The reference library follows Android system colors on supported devices; the camera stays neutral, with a graduated opacity ruler and subtle haptic feedback.

---

## Installation & Usage

Use **Open camera** to shoot directly, or choose an optional reference from the library. The camera keeps its neutral HUD, and the review screen offers save and share for either mode.

### Film Engine preview

Original is the default and uses the camera file directly. Chrome, Portrait 400 and Gold use the same SDR film shader in the Skia viewfinder and full-resolution JPEG export. Film recipes disable hardware HDR. The HUD can switch to a native viewfinder while keeping film export enabled. The system camera and failed film exports return Original. GPU performance and device color parity remain unverified. The Android and iOS app identifier is `com.rawpose.app`.

**Requirements:** Android 7.0+, `arm64` CPU. APK size varies by release (additional installation space required).

### How it works
1. **Select a reference:** Pick an image from your gallery or use one of the four provisional pose illustrations.
2. **Align the overlay:** Drag to move, pinch to scale, and twist with two fingers to rotate. Use the **mirror** button when matching mirror selfies, or **reset** if the image goes off-screen.
3. **Adjust visibility:** Lower the opacity slider (5%–95%) to see yourself behind the guide, then **lock** the overlay to prevent accidental drags and free up pinch-to-zoom for the camera.
4. **Capture & compare:** Capture at the resolution negotiated by the camera (with flash, rule-of-thirds grid, front/back toggle, and hardware HDR if supported). When using a reference, review the result with a before/after slider before saving or sharing. The comparison view retains the reference placement and mirror state used at capture.

> **Tip:** If your device's camera pipeline has issues with the custom camera view, tap the **native camera** button in the top bar to delegate capture to your phone's default camera app.

---

## Development

### Tech Stack
- **Framework:** Expo SDK 58, React Native 0.88 (New Architecture enabled)
- **Camera:** `react-native-vision-camera` 5.2.5 + `react-native-vision-camera-worklets` · Skia 2.14.0 + `react-native-vision-camera-skia` 5.2.5
- **Animations & Gestures:** `react-native-reanimated` 4.7, `react-native-gesture-handler` 3.3, `react-native-worklets` 0.13
- **Navigation & Media:** React Navigation 7 (native stack), `expo-image-picker`, `expo-media-library`, `expo-sharing`
- **UI:** Custom dark theme (`StyleSheet` + tokens in `src/theme`), `phosphor-react-native`, Geist fonts

### Project Structure

```text
App.tsx                        Root providers and Native Stack (Import -> Camera -> Compare)
src/
├── assets/samples.ts          Bundled reference silhouettes (1080×1440 PNGs)
├── components/
│   ├── BeforeAfterSlider.tsx  Reanimated clip comparison slider
│   ├── CameraControls.tsx     Shutter, opacity, flash, mirror, lock, reset, camera flip
│   ├── GhostOverlay.tsx       Simultaneous pan, focal pinch, and rotation worklets
│   ├── GridOverlay.tsx        Rule-of-thirds guides
│   ├── OpacitySlider.tsx      Overlay opacity control (5%–95%)
│   └── TopToolbar.tsx         Back, HDR toggle, grid toggle, native-camera fallback
├── hooks/useProCamera.ts      Permissions, max-resolution negotiation, HDR, photo capture
├── screens/                   ImportScreen, CameraScreen, CompareScreen
├── theme/                     Colors, spacing tokens, navigation theme
└── types/                     Route params, media, and camera types
```

### Prerequisites
**Expo Go is not supported** because `react-native-vision-camera` requires native modules.

- **Node.js:** 22+ (`.nvmrc` included)
- **Android:** JDK 17–21, Android SDK 36, NDK `27.1.12297006`
- **iOS:** Xcode 16+, CocoaPods, and a physical device

```bash
sdkmanager "platforms;android-36" "build-tools;36.0.0" "ndk;27.1.12297006"
```

### Local Setup

```bash
npm ci
npx expo prebuild        # Generates android/ and ios/ native projects
npm run android          # Builds and installs the dev client
npm start                # Starts Metro bundler
```

### Scripts

| Command | Description |
| --- | --- |
| `npm start` | Start Metro for the development build |
| `npm run android` / `npm run ios` | Compile and install the native app |
| `npm run prebuild` | Regenerate native folders from `app.json` |
| `npm run typecheck` | Run TypeScript check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint |
| `npm run assets` | Regenerate icons and grain (requires Python 3 + Pillow) |

### Building the Release APK
`npx expo prebuild` configures the `release` variant with the debug keystore so it can be installed directly on devices:

```bash
npx expo prebuild
cd android
JAVA_HOME=/usr/lib/jvm/java-21-openjdk ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Output path: `android/app/build/outputs/apk/release/app-release.apk`.

### Cloud builds
GitHub Actions runs TypeScript, ESLint and Expo Doctor. The [Android test APK workflow](https://github.com/cognitivee/truegrain/actions/workflows/build-android.yml) builds a standalone ARM64 APK; download the ZIP from the successful run's Artifacts section (available for seven days). Test builds use debug signing and are not official releases.

---

## Implementation Notes

### VisionCamera v5 API
This project targets VisionCamera v5, which breaks compatibility with v4 tutorials:
- Format negotiation uses `usePhotoOutput({ targetResolution })` + `constraints` instead of `useCameraFormat`.
- HDR is enabled via `constraints={[{ photoHDR: true }]}` rather than a `photoHdr` prop.
- Captures run through `photoOutput.capturePhotoToFile(...)` and return `PhotoFile.filePath` without a `file://` prefix (normalized in `useProCamera.ts`).
- `react-native-vision-camera-worklets` is required to drive `zoom` with a Reanimated `SharedValue`.

### Platform Fixes
- **EXIF Orientation:** `capturePhotoToFile` can return a landscape bitmap with `orientation: 'right'`. `useProCamera.ts` swaps width and height metadata so portrait captures match the comparison frame without letterboxing.
- **Android Touch Coordinates:** During slider drags, Android reports `locationX` relative to the child view under the finger, causing jumps when crossing the thumb. `OpacitySlider` calculates position using `pageX` minus the track origin measured via `measureInWindow`.

### Permissions & Limitations
- **Permissions:** Uses `CAMERA` and `READ_MEDIA_IMAGES` (Android) / `NSCameraUsageDescription` and `NSPhotoLibrary*UsageDescription` (iOS). Microphone permission is omitted since video recording is not supported.
- **Known limitations:** Photo-only (no video, RAW, or burst mode); HDR depends on hardware reporting `supportsPhotoHDR`; APK targets `arm64-v8a` only; iOS is configured but untested on physical hardware.

## Contributing & License

Pull requests are welcome—see [CONTRIBUTING.md](./CONTRIBUTING.md) first.  
Licensed under **MIT**. The asset script generates icons and grain. Pose references are maintained separately.
