# Contributing to RawPose

Thanks for taking a look. This project is small on purpose: a camera, optional reference overlay, photo review and an SDR recipe prototype. The goal is to keep it readable.

## Setup

```bash
npm install
npx expo prebuild
npm run android    # or npm run ios
npm start          # Metro, second terminal
```

You need a **development build**. Expo Go cannot load `react-native-vision-camera`.

Android requires JDK 17–21, Android SDK 36 and NDK `27.1.12297006`:

```bash
sdkmanager "platforms;android-36" "build-tools;36.0.0" "ndk;27.1.12297006"
```

## Before opening a PR

```bash
npm run typecheck
npm run lint
npx expo-doctor
node --test scripts/film.test.mjs scripts/film-skia.test.mjs
```

Record every check result, including any Expo Doctor mismatch. If you touched native config, also run `npx expo prebuild --clean` and build the app again.

## Code conventions

### TypeScript

- `strict`, `noUncheckedIndexedAccess` and `noUnusedLocals` are on.
- No `any`, no `as unknown as`, no non-null assertions unless the invariant is documented next to it.
- Domain types live in `src/types`. Route params are typed in `RootStackParamList` and nowhere else.

### Reanimated

- Every gesture that moves the overlay runs inside a worklet: no `runOnJS` per frame.
- Shared values are mutated only from worklets or from the responder slider, never during render.
- Read `opacity` and other animated values through `SharedValue`, not React state, so the UI thread stays independent.
- `useAnimatedStyle` dependencies are the shared values themselves; do not capture changing props inside a worklet.
- The React Compiler immutability rule is disabled for components and screens on purpose — Reanimated requires mutating `.value`.

### Camera

- Resolution is negotiated, never hardcoded: `device.getSupportedResolutions('photo')` and take the largest area.
- HDR is a constraint (`{ photoHDR: true }`) and only when `device.supportsPhotoHDR`.
- `PhotoFile.filePath` has no scheme. Normalize with `file://` before handing a path to media APIs.
- `expo-camera` must not be added: it conflicts with VisionCamera at the native level.
- The native-camera fallback exists for vendor ISP bugs. Do not remove it without testing on a low-end Android device.

### UI

- Colors, spacing, radii and typography come from `src/theme`. No raw hex codes in components.
- Screens own data fetching and navigation; components receive props and callbacks.
- Accessibility labels are required on icon-only controls.

## Film recipes

Run `node scripts/generate-film.mjs` to regenerate the three original 17³ LUTs and `node --test scripts/film.test.mjs scripts/film-skia.test.mjs` to check their reproducibility and interpolation. The LUTs use transfer-encoded SDR sRGB in red-fastest .cube order. The reference pixel function applies grain and vignette in linear light.

Original uses the captured file with its EXIF geometry intact. SDR recipes use one SkSL effect for Skia preview and a separate full-resolution render of the encoded camera JPEG. Export reads sRGB pixel values from the tagged working surface, writes a temporary JPEG through Nitro Image, and checks the dimensions before handing it to review. The original and the reference overlay stay separate. Use Original for hardware HDR or the system camera.

The CanvasKit tests exercise the shader, CPU color agreement and EXIF fixtures on the development host. Use a GitHub Actions test APK on a physical phone to verify the native JPEG encoder, front and rear geometry, preview frame rate, color parity and fallback paths. The preview integration performs a per-frame CPU copy between runtimes.

## Adding a sample pose

Keep the existing sample IDs and filenames when replacing artwork. Fit the artwork proportionally in a transparent 3:4 canvas up to 1080 × 1440. Inspect PNG alpha and edges against light and dark backgrounds. The asset generator updates icons and grain while the bundled pose PNGs are maintained separately.

The bundled editorial illustrations are provisional, AI-generated design assets. Photo capture, film recipes and JPEG export run independently of generative AI.

## Releasing the APK

Public APKs are distributed through GitHub Releases. The existing PoseGhost v0.1.0 binary is retained in `releases/` for compatibility with old links.

Bump `expo.version` and `expo.android.versionCode` in `app.json`, plus the version fields in `package.json` and `package-lock.json`. Commit to main with the exact subject `release: vX.Y.Z`. The Android workflow checks TypeScript and ESLint, builds the standalone ARM64 APK, checks its metadata and checksum, and publishes the versioned APK and SHA256SUMS after a successful build. Existing releases are never overwritten. Ordinary pushes produce test artifacts only.

The APK currently uses the debug keystore; do not change the signing key without planning migration for existing installations.

## Documentation

`README.md` is the source of truth and is translated into `README.es.md`, `README.zh.md` and `README.pt.md`. Keep the section order identical: install and usage first, technical details after the horizontal rule. When you change behaviour, update all four.

## Commit style

Conventional commits, one concern per commit:

```text
feat(overlay): add two-finger rotation
fix(camera): normalize PhotoFile path to file://
docs(readme): document the VisionCamera 5 API mapping
```

## Pull request checklist

- [ ] `npm run typecheck` and `npm run lint` pass
- [ ] Tested on a physical Android device (camera apps do not behave in emulators)
- [ ] No new dependency without a reason in the PR description
- [ ] `README.md` updated if behaviour, permissions or scripts changed
- [ ] Screenshots or a short clip for UI changes

## License

By contributing you agree that your work is released under the [MIT License](./LICENSE).
