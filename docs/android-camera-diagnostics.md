# Android camera diagnostics (test builds)

For a fresh startup reproduction, connect the phone with USB debugging enabled,
install the exact test APK, and record its version first. Replace the APK path:

```sh
adb install -r /path/to/rawpose-test.apk
adb shell dumpsys package com.rawpose.app | grep -E 'versionCode=|versionName='
adb shell am force-stop com.rawpose.app
adb logcat -c
adb logcat -v threadtime > rawpose-startup-logcat.txt
```

Leave logcat running, open RawPose normally, enter the camera once, and wait at
least 30 seconds. Note when the black preview, error, first visible image, or
retry appears. Stop logcat with Ctrl-C. If the preview never recovers, tap retry
once and record another 30 seconds. Share the version, timestamps, outcome and
log; full logcat can contain information from other apps, so review it first.
These commands are for the tester; no device operation is performed by the build.

For 0.4.1, `RawPoseCameraDiagnostic` includes a generation on lifecycle events:
`configured`, `started`, `stopped`, `preview-started` (first preview frame),
`preview-stopped`, `error`, and timer arm/cancellation. `cancelled: true` on a
callback means that callback cancelled a pending recovery timer. Compare these
events with the existing `attempt`, `timeout`, and `ready` snapshots, CameraX
messages, and Surface/BufferQueue errors in the full log. `configured` plus
`started` without `preview-started` points to a different stage from a session
that never starts. A timeout followed by a new attempt before readiness differs
from a delayed retry after readiness. The earlier 0.4.0 build does not include
the new lifecycle events. Neither event sequence alone proves a hardware cause.

In the supplied 0.4.0 trace, three sessions each reported camera-not-active
while configured but not started, then reached ready within 145–216 ms and
produced frames. Facing changed between sessions, but the trace does not show
whether those switches were user initiated. The SurfaceView abandonment followed
surface destruction, and there was no camera permission or connect rejection.
VisionCamera 5.2.5 can call `setZoom` when its controller becomes available,
before session start; 0.4.1 defers that call until configured and started. The
trace does not identify the operation that produced the error, so the cause
and the effect of that change still require a new device test.

With camera permission granted, RawPose writes a Camera2 capability snapshot to
`RawPoseCameraNative` and session attempts, readiness, errors and timeouts to
`RawPoseCameraDiagnostic`. To collect only these
app messages after opening the camera, use:

```sh
adb logcat -d -s RawPoseCameraNative:I RawPoseCameraDiagnostic:I ReactNativeJS:W '*:S'
```

The React Native tag can include other app warnings; review the output before
sharing it. Diagnostics omit error text, paths and image data. Numeric camera
IDs are preserved for correlation; other IDs are redacted as null because they
may contain vendor identifiers. Null or `unknown` means the probe could not
establish a value, not that a feature is unsupported.

`sceneHdr` reports Camera2 HDR scene mode; `extensionHdr` reports the Android
camera HDR extension (API 31+); `jpegR` reports Camera2 JPEG_R output (API 34+).
Dynamic range profiles describe stream capabilities, not photo HDR capture.
VisionCamera's `supportsPhotoHDR` reports its CameraX Ultra HDR output capability.
These are separate capabilities, and none proves that RawPose captured an HDR
photo. An advertised VisionCamera photo HDR capability can be requested for an
original JPEG; the session may decline it. A reported session setting does not
verify the pixels. Camera2 scene HDR remains unverified and is not requested:
the installed VisionCamera ImageCapture API provides no still-only request hook.
Rear camera labels identify selectable inputs, not optical lens types.
