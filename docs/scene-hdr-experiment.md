# Scene HDR experiment (Android)

This is an unverified experiment. The default build disables it. The scoped
`experiment/rawpose-scene-hdr` CI build enables it; the main release workflow
does not. The application remains `com.rawpose.app`, version 0.3.4, code 7.

`npm ci` applies the version- and hash-checked VisionCamera 5.2.5 patch. It
stops if the installed source differs. It changes the existing photo output's
ImageCapture builder, not the repeating preview request. No second photo output
is bound. The test option requests Camera2 scene HDR on still requests only;
it is distinct from the existing JPEG Ultra HDR option and does not demonstrate
that the camera produced an HDR image.

For the existing generated Android project, after `npm ci`, ensure its
`android/app/build.gradle` has versionCode 7 and versionName `0.3.4`, then run:

```sh
cd android
ANDROID_HOME=/home/infunde/Android/Sdk ./gradlew :app:compileDebugKotlin -PrawposeSceneHdrExperiment=true --no-daemon
ANDROID_HOME=/home/infunde/Android/Sdk ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a -PrawposeSceneHdrExperiment=true --no-daemon
```

The resulting local APK is `android/app/build/outputs/apk/release/app-release.apk`.
The CI artifact is `rawpose-test-arm64-v8a`. Do not install automatically.
Without the property, the control is unavailable and the normal Ultra HDR path
is retained. The generated project is not tracked; a fresh prebuild derives its
version from `app.json`.

On a supported camera, tap **A/B: Off** to enter SDR and tap again to request
scene HDR. Alternate the button between SDR and Scene requested; long press to
exit. The experiment disables the recipe, flash, Ultra HDR and zoom changes and
restarts the camera at its neutral zoom for each mode. It checks the advertised
scene and control modes and request keys. If the selected camera changes or a
stale output is used, capture is rejected. A fallback may change resolution;
stop the comparison if it does.

Use one static, high-contrast scene and take ten alternating SDR and scene-HDR
photographs, keeping framing and lighting fixed. Compare highlight clipping,
shadow detail and noise, color, skin and exposure. A scene-HDR JPEG has no
expected gain map. Save chosen images through the app and export them manually
through the device's normal photo tools; nothing is shared automatically.

To export the bounded, local JSON result and save-latency events, run:

```sh
adb logcat -d -v raw -s RawPoseSceneHdr:I '*:S' > rawpose-scene-hdr.jsonl
```

The `capture` number associates still-result events with save events. Requested
and actual fields are separate; null means unavailable. Review the file before
sharing. The log is limited to 40 result events and 40 save events per process.
Preview repeating metadata is not sampled, so unchanged preview behavior and
actual applied camera settings remain hardware verification tasks. Timing and
metadata do not establish that the resulting pixels contain HDR.
