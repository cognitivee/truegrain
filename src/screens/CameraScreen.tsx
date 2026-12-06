import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera, useCameraDevice, useCameraDevices } from 'react-native-vision-camera';

import { CameraControls } from '@/components/CameraControls';
import { FilmPreview } from '@/components/FilmPreview';
import { GhostOverlay } from '@/components/GhostOverlay';
import { GridOverlay } from '@/components/GridOverlay';
import { LensSelector } from '@/components/LensSelector';
import { RecipeStrip } from '@/components/RecipeStrip';
import type { RecipeId } from '@/film/recipes';
import { exportFilm } from '@/film/exportFilm';
import { TopToolbar } from '@/components/TopToolbar';
import { useProCamera } from '@/hooks/useProCamera';
import { colors, overlay as overlayTokens, spacing, typography } from '@/theme';
import type { CameraFacing, FlashMode, OverlayTransform } from '@/types/camera';
import type { ComparisonCapture } from '@/types/media';
import type { RootStackParamList } from '@/types/navigation';
import { createCameraDiagnosticGate, diagnosticCameraId } from '@/utils/cameraDiagnostics';
import { cameraAttempts, getRearLenses, isLogicalLens, resolveLens } from '@/utils/cameraLenses';
import { createCameraRecovery, type CameraLifecycleEvent } from '@/utils/cameraRecovery';
import { shouldRequestPhotoHdr } from '@/utils/photoHdr';
import { resolveSceneTest, type SceneTest } from '@/utils/sceneHdrExperiment';

type CameraScreenProps = NativeStackScreenProps<RootStackParamList, 'Camera'>;

const FLASH_ORDER: readonly FlashMode[] = ['off', 'auto', 'on'];
const nativeDiagnostics =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<{
        logCapabilitiesAsync(): Promise<void>;
        logSessionAsync(snapshot: string): Promise<void>;
        sceneHdrExperimentAvailableAsync(): Promise<boolean>;
        camera2ExperimentAvailableAsync(): Promise<boolean>;
        discoverCamera2CandidatesAsync(): Promise<
          {
            id: string;
            public: boolean;
            logical: boolean;
            facing: number | null;
            focalMm: number | null;
            sensorWidthMm: number | null;
            sensorHeightMm: number | null;
          }[]
        >;
        setSceneHdrExperimentAsync(active: boolean, scene: boolean, id: string): Promise<boolean>;
        beginSceneCaptureAsync(): Promise<number>;
        finishSceneCaptureAsync(id: number, saved: boolean): Promise<void>;
      }>('RawPoseCameraDiagnostics')
    : null;

export function CameraScreen({ route, navigation }: CameraScreenProps) {
  const { reference } = route.params;
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [recovery] = useState(createCameraRecovery);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') recovery.cancel();
      setAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, [recovery]);

  const [recipe, setRecipe] = useState<RecipeId>('original');
  const [facing, setFacing] = useState<CameraFacing>('back');
  const [rearId, setRearId] = useState<string>();
  const [attemptIndex, setAttempt] = useState(0);
  const [retryKey, setRetryKey] = useState(0);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [flash, setFlash] = useState<FlashMode>('off');
  const [hdrEnabled, setHdrEnabled] = useState(false);
  const [gridEnabled, setGridEnabled] = useState(true);
  const [locked, setLocked] = useState(false);
  const [mirrored, setMirrored] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [nativeCameraBusy, setNativeCameraBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [nativePreview, setNativePreview] = useState(Platform.OS === 'android');
  const [sceneExperimentAvailable, setSceneExperimentAvailable] = useState(false);
  const [camera2ExperimentAvailable, setCamera2ExperimentAvailable] = useState(false);
  const [discoveringCamera2, setDiscoveringCamera2] = useState(false);
  const [sceneTest, setSceneTest] = useState<SceneTest>('off');
  const [sceneBusy, setSceneBusy] = useState(false);
  const busy = useRef(false);
  const sceneSwitchBusy = useRef(false);
  const liveFilm = recipe !== 'original' && !nativePreview;
  const useNativePreview = useCallback(() => setNativePreview(true), []);
  const devices = useCameraDevices();
  const defaultRear = useCameraDevice('back');
  const defaultFront = useCameraDevice('front');
  const rear = getRearLenses(
    devices,
    defaultRear,
    new Set(),
    Platform.OS === 'android' ? 'android' : 'ios',
  );
  const front = defaultFront ?? devices.find((candidate) => candidate.position === 'front');
  const selected = resolveLens(rear, front, facing, rearId);
  const attempts = cameraAttempts(selected, rear, Platform.OS === 'android');
  const attempt = attemptIndex < attempts.length ? attemptIndex : 0;
  const currentAttempt = attempts[attempt];
  const device = currentAttempt?.device;
  const cameraActive = isFocused && appActive && !nativeCameraBusy;
  const sessionHdr = sceneTest === 'off' && hdrEnabled && !currentAttempt?.conservative;
  const selectedDeviceId = device?.id;
  const conservativeAttempt = currentAttempt?.conservative ?? false;
  const cameraKey = `${device?.id}-${attempt}-${retryKey}-${sessionHdr}-${cameraActive}-${liveFilm}`;
  const diagnosticGeneration = `${diagnosticCameraId(selectedDeviceId)}-${attempt}-${retryKey}-${sessionHdr}-${cameraActive}-${liveFilm}`;
  const onLifecycle = useCallback(
    (event: CameraLifecycleEvent, cause?: Error) => {
      const cancelled = recovery.event(cameraKey, event);
      if (cancelled) setStartupError(null);
      if (Platform.OS !== 'android') return;
      const snapshot = JSON.stringify({
        event,
        generation: diagnosticGeneration,
        cancelled,
        errorKind: cause?.message.includes('Camera is not active')
          ? 'camera-not-active'
          : 'other-or-none',
      });
      if (nativeDiagnostics) void nativeDiagnostics.logSessionAsync(snapshot).catch(() => {});
      else console.warn('RawPoseCameraDiagnostic', snapshot);
    },
    [cameraKey, recovery, diagnosticGeneration],
  );

  const opacity = useSharedValue<number>(overlayTokens.defaultOpacity);
  const referenceTransform = useSharedValue<OverlayTransform>({
    translateX: 0,
    translateY: 0,
    scale: 1,
    rotation: 0,
  });
  const camera = useProCamera({
    device,
    liveFilm,
    conservative: currentAttempt?.conservative ?? false,
    attempt: attempt + retryKey * 1000,
    flash,
    hdrEnabled: sessionHdr,
    isActive: cameraActive,
    onLifecycle,
  });

  useEffect(() => {
    let mounted = true;
    if (nativeDiagnostics) {
      void nativeDiagnostics
        .setSceneHdrExperimentAsync(false, false, '')
        .then(() => nativeDiagnostics.sceneHdrExperimentAvailableAsync())
        .then((available) => {
          if (mounted) setSceneExperimentAvailable(available);
        })
        .catch(() => {});
      void nativeDiagnostics
        .camera2ExperimentAvailableAsync()
        .then((available) => {
          if (mounted) setCamera2ExperimentAvailable(available);
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
      void nativeDiagnostics?.setSceneHdrExperimentAsync(false, false, '').catch(() => {});
    };
  }, []);

  const discoverCamera2 = async () => {
    if (!nativeDiagnostics || !hasPermission || !isFocused || discoveringCamera2) return;
    setDiscoveringCamera2(true);
    try {
      const candidates = await nativeDiagnostics.discoverCamera2CandidatesAsync();
      const lines = candidates.map(
        (candidate) =>
          `ID ${candidate.id}: ${candidate.facing === 1 ? 'rear' : candidate.facing === 0 ? 'front' : 'other'}${candidate.logical ? ', logical' : ''}${candidate.public ? ', public' : ', candidate'}${candidate.focalMm ? `, ${candidate.focalMm.toFixed(1)} mm` : ''}`,
      );
      Alert.alert(
        'Camera2 candidates',
        `Characteristics only; camera access and preview are not verified.\n\n${lines.join('\n') || 'No candidates found.'}`,
      );
    } catch {
      Alert.alert(
        'Camera discovery unavailable',
        'Return to the camera screen and check camera permission.',
      );
    } finally {
      setDiscoveringCamera2(false);
    }
  };

  const changeSceneTest = async (next: SceneTest) => {
    if (
      !nativeDiagnostics ||
      !device ||
      sceneBusy ||
      photoBusy ||
      busy.current ||
      sceneSwitchBusy.current ||
      (!camera.isReady && next !== 'off')
    )
      return;
    sceneSwitchBusy.current = true;
    setSceneBusy(true);
    try {
      const supported = await nativeDiagnostics.setSceneHdrExperimentAsync(
        next !== 'off',
        next === 'scene',
        device.id,
      );
      if (next !== 'off' && !supported) {
        setSceneTest('off');
        setRetryKey((value) => value + 1);
        Alert.alert(
          'Scene HDR unavailable',
          'This camera does not advertise the required controls.',
        );
        return;
      }
      setHdrEnabled(false);
      setRecipe('original');
      setFlash('off');
      setSceneTest(resolveSceneTest(next, sceneExperimentAvailable, supported));
      setRetryKey((value) => value + 1);
    } catch {
      Alert.alert('Experiment unavailable', 'The camera experiment could not be configured.');
    } finally {
      sceneSwitchBusy.current = false;
      setSceneBusy(false);
    }
  };

  const [referenceViewport, setReferenceViewport] = useState({ width: 0, height: 0 });

  const zoomOrigin = useSharedValue(1);
  const { canRequestPermission, hasPermission, requestPermission, clearError } = camera;
  useLayoutEffect(() => {
    recovery.update({
      key: cameraKey,
      eligible: cameraActive && hasPermission && !!device && !liveFilm,
      configured: camera.isConfigured,
      started: camera.isStarted,
    });
  }, [
    cameraKey,
    cameraActive,
    hasPermission,
    device,
    liveFilm,
    camera.isConfigured,
    camera.isStarted,
    recovery,
  ]);
  const latestCameraError = useRef(camera.error);
  const diagnosticsGate = useRef(createCameraDiagnosticGate()).current;
  useLayoutEffect(() => {
    latestCameraError.current = camera.error;
  }, [camera.error]);

  // VisionCamera reports controller and session failures through one callback.
  // Emit at most one snapshot per event and attempt; never log image data or
  // arbitrary native error messages, which can contain paths or other data.
  const logCameraDiagnostic = (event: 'error' | 'timeout' | 'ready' | 'attempt') => {
    if (Platform.OS !== 'android') return;
    if (!diagnosticsGate(cameraKey, event)) return;
    try {
      const snapshot = JSON.stringify({
        event,
        errorKind: camera.error?.includes('Camera is not active')
          ? 'camera-not-active'
          : 'other-or-none',
        facing,
        selectedId: diagnosticCameraId(selectedDeviceId),
        attempt,
        retry: retryKey,
        conservative: conservativeAttempt,
        active: cameraActive,
        configured: camera.isConfigured,
        started: camera.isStarted,
        ready: camera.isReady,
        hdrRequested: hdrEnabled,
        hdrConstraintRequested: shouldRequestPhotoHdr(
          sessionHdr,
          conservativeAttempt,
          device?.supportsPhotoHDR,
        ),
        sessionHdrEnabled: camera.sessionHdrEnabled,
        targetResolution: camera.targetResolution,
        devices: devices.slice(0, 16).map((input) => ({
          id: diagnosticCameraId(input.id),
          position: input.position,
          type: input.type,
          virtual: input.isVirtualDevice,
          physical: input.physicalDevices.slice(0, 8).map((member) => ({
            id: diagnosticCameraId(member.id),
            type: member.type,
          })),
          minZoom: input.minZoom,
          maxZoom: input.maxZoom,
          zoomLensSwitchFactors: input.zoomLensSwitchFactors.slice(0, 8),
          supportsPhotoHDR: input.supportsPhotoHDR,
        })),
      });
      if (nativeDiagnostics) {
        void nativeDiagnostics.logSessionAsync(snapshot).catch(() => {});
      } else {
        console.warn('RawPoseCameraDiagnostic', snapshot);
      }
    } catch {
      console.warn('RawPoseCameraDiagnostic: capability snapshot unavailable');
    }
  };

  const latestDiagnostic = useRef(logCameraDiagnostic);
  useLayoutEffect(() => {
    latestDiagnostic.current = logCameraDiagnostic;
  });

  useEffect(() => {
    if (camera.error) logCameraDiagnostic('error');
  });

  useEffect(() => {
    if (Platform.OS !== 'android' || !hasPermission) return;
    if (!nativeDiagnostics) {
      console.warn('RawPoseCameraNative: module unavailable');
      return;
    }
    void nativeDiagnostics.logCapabilitiesAsync().catch(() => {
      console.warn('RawPoseCameraNative: probe failed');
    });
  }, [hasPermission]);

  useEffect(() => {
    if (!hasPermission || !device || !cameraActive) return;
    logCameraDiagnostic(camera.isReady ? 'ready' : 'attempt');
  });

  useEffect(() => {
    if (!cameraActive || !hasPermission || !device || camera.isReady || liveFilm) return;
    const armed = recovery.arm(cameraKey, () => {
      latestDiagnostic.current('timeout');
      setStartupError(
        (previous) => previous ?? latestCameraError.current ?? 'Camera did not start.',
      );
      if (attempt + 1 < attempts.length)
        setAttempt((current) => (current === attempt ? attempt + 1 : current));
    });
    if (armed) onLifecycle('timer-armed');
    return () => {
      if (recovery.cancel()) onLifecycle('timer-cancelled');
    };
  }, [
    attempt,
    attempts.length,
    camera.isReady,
    currentAttempt?.conservative,
    device,
    hasPermission,
    cameraActive,
    cameraKey,
    liveFilm,
    recovery,
    onLifecycle,
    retryKey,
  ]);

  const retryCamera = useCallback(() => {
    recovery.cancel();
    setStartupError(null);
    clearError();
    setAttempt(0);
    setRetryKey((current) => current + 1);
  }, [clearError, recovery]);

  useEffect(() => {
    if (isFocused && !hasPermission && canRequestPermission) {
      void requestPermission();
    }
  }, [canRequestPermission, hasPermission, isFocused, requestPermission]);

  const handleCapture = useCallback(async () => {
    if (busy.current || sceneSwitchBusy.current) return;
    busy.current = true;
    setPhotoBusy(true);
    const transformAtShutter = referenceTransform.value;
    const mirroredAtShutter = mirrored;

    let sceneCapture: number | undefined;
    let saved = false;
    try {
      if (sceneTest !== 'off' && nativeDiagnostics) {
        sceneCapture = await nativeDiagnostics.beginSceneCaptureAsync();
      }
      let photo = await camera.capture();
      saved = true;
      if (recipe !== 'original') {
        try {
          if (camera.sessionHdrEnabled !== false) {
            throw new Error('The camera did not confirm an SDR capture session.');
          }
          photo = await exportFilm(photo, recipe);
        } catch (cause) {
          Alert.alert(
            'Original photo retained',
            cause instanceof Error ? cause.message : 'The film JPEG could not be rendered.',
          );
        }
      }
      const capture: ComparisonCapture = {
        ...photo,
        referenceTransform: transformAtShutter,
        referenceMirrored: mirroredAtShutter,
        referenceViewport,
      };
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      if (navigation.isFocused()) navigation.navigate('Compare', { reference, capture });
    } catch (cause) {
      Alert.alert(
        'Shot failed',
        cause instanceof Error ? cause.message : 'The camera did not return a photo.',
      );
    } finally {
      if (sceneCapture !== undefined && nativeDiagnostics) {
        await nativeDiagnostics.finishSceneCaptureAsync(sceneCapture, saved).catch(() => {});
      }
      busy.current = false;
      setPhotoBusy(false);
    }
  }, [
    camera,
    mirrored,
    navigation,
    recipe,
    reference,
    referenceTransform,
    referenceViewport,
    sceneTest,
  ]);

  const handleNativeCamera = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const transformAtShutter = referenceTransform.value;
    const mirroredAtShutter = mirrored;
    setNativeCameraBusy(true);

    try {
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 1,
        exif: false,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      if (!asset) {
        throw new Error('The native camera returned no image.');
      }

      navigation.navigate('Compare', {
        reference,
        capture: {
          uri: asset.uri,
          width: asset.width,
          height: asset.height,
          capturedAt: Date.now(),
          mirrored: null,
          mimeType: asset.mimeType,
          referenceTransform: transformAtShutter,
          referenceMirrored: mirroredAtShutter,
        },
      });
    } catch (cause) {
      Alert.alert(
        'Native camera unavailable',
        cause instanceof Error ? cause.message : 'The system camera app could not be opened.',
      );
    } finally {
      busy.current = false;
      setNativeCameraBusy(false);
    }
  }, [mirrored, navigation, reference, referenceTransform]);

  const handleCycleFlash = useCallback(() => {
    if (sceneTest !== 'off' || sceneBusy) return;
    setFlash((current) => {
      const index = FLASH_ORDER.indexOf(current);
      return FLASH_ORDER[(index + 1) % FLASH_ORDER.length] ?? 'off';
    });
  }, [sceneTest, sceneBusy]);

  const handleToggleLock = useCallback(() => {
    void Haptics.selectionAsync();
    setLocked((current) => !current);
  }, []);

  const handleToggleMirror = useCallback(() => {
    setMirrored((current) => !current);
  }, []);

  const hasFront = Boolean(front);
  const handleFlipCamera = useCallback(() => {
    if (sceneTest !== 'off' || sceneBusy) return;
    if (busy.current) return;
    if (facing === 'back' && !hasFront) return;
    retryCamera();
    setFacing(facing === 'front' ? 'back' : 'front');
  }, [facing, hasFront, retryCamera, sceneTest, sceneBusy]);

  const selectLens = (id: string) => {
    if (sceneTest !== 'off' || sceneBusy) return;
    if (busy.current) return;
    const next = rear.options.find((option) => option.device.id === id)?.device;
    if (!next) return;
    retryCamera();
    setRearId(id);
    setFacing('back');
  };

  const handleResetOverlay = useCallback(() => {
    setResetKey((current) => current + 1);
  }, []);

  const zoomGesture = Gesture.Pinch()
    .enabled(camera.isReady && sceneTest === 'off' && !sceneBusy && (!reference || locked))
    .onStart(() => {
      zoomOrigin.value = camera.zoom.value;
    })
    .onUpdate((event) => {
      const next = zoomOrigin.value * event.scale;
      camera.zoom.value = Math.min(Math.max(next, camera.zoomBounds.min), camera.zoomBounds.max);
    });

  return (
    <View style={[styles.screen, { paddingLeft: insets.left, paddingRight: insets.right }]}>
      <StatusBar style="light" hidden={false} />

      <View style={{ paddingTop: insets.top }}>
        <TopToolbar
          onBack={() => navigation.goBack()}
          gridEnabled={gridEnabled}
          onToggleGrid={() => setGridEnabled((current) => !current)}
          hdrEnabled={camera.sessionHdrEnabled === true}
          hdrRequested={hdrEnabled}
          hdrPending={
            hdrEnabled && camera.hdrSupport === 'supported' && camera.sessionHdrEnabled === null
          }
          hdrSupported={
            sceneTest === 'off' &&
            !sceneBusy &&
            recipe === 'original' &&
            camera.hdrSupport === 'supported'
          }
          hdrUnavailableReason={
            Platform.OS === 'android' && camera.hdrSupport === 'unsupported'
              ? 'JPEG Ultra HDR unavailable; Camera2 scene HDR is unverified'
              : undefined
          }
          onToggleHdr={() => setHdrEnabled((current) => !current)}
          onNativeCamera={handleNativeCamera}
          nativeCameraBusy={nativeCameraBusy}
        />
        {sceneExperimentAvailable ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Scene HDR experiment: ${sceneTest}. Long press to exit.`}
            disabled={sceneBusy || photoBusy || (!camera.isReady && sceneTest === 'off')}
            onPress={() => void changeSceneTest(sceneTest === 'sdr' ? 'scene' : 'sdr')}
            onLongPress={() => void changeSceneTest('off')}
            style={{ alignSelf: 'center', padding: 8 }}
          >
            <Text style={{ color: colors.textPrimary }}>
              A/B: {sceneTest === 'scene' ? 'Scene requested' : sceneTest === 'sdr' ? 'SDR' : 'Off'}
            </Text>
          </Pressable>
        ) : null}
        {camera2ExperimentAvailable ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Discover experimental Camera2 candidates"
            disabled={!hasPermission || !isFocused || discoveringCamera2 || photoBusy || sceneBusy}
            onPress={() => void discoverCamera2()}
            style={{ alignSelf: 'center', padding: 8 }}
          >
            <Text style={{ color: colors.textPrimary }}>
              {discoveringCamera2 ? 'Scanning camera IDs…' : 'Scan camera IDs (experimental)'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View
        style={styles.preview}
        onLayout={({
          nativeEvent: {
            layout: { width, height },
          },
        }) => {
          setReferenceViewport({ width, height });
        }}
      >
        <GestureDetector gesture={zoomGesture}>
          <View style={StyleSheet.absoluteFill}>
            {camera.device && hasPermission ? (
              liveFilm ? (
                <FilmPreview
                  key={cameraKey}
                  recipe={recipe}
                  device={camera.device}
                  {...camera.bindings}
                  onPreviewFailure={useNativePreview}
                />
              ) : (
                <Camera
                  key={cameraKey}
                  style={StyleSheet.absoluteFill}
                  device={camera.device}
                  resizeMode="cover"
                  onPreviewStarted={() => onLifecycle('preview-started')}
                  onPreviewStopped={() => onLifecycle('preview-stopped')}
                  {...camera.bindings}
                />
              )
            ) : hasPermission ? (
              <View style={styles.loading}>
                <ActivityIndicator color={colors.accent} />
                <Text style={styles.loadingLabel}>
                  No {facing === 'back' ? 'rear' : 'front'} camera available.
                </Text>
              </View>
            ) : null}
          </View>
        </GestureDetector>

        {reference ? (
          <GhostOverlay
            source={{ uri: reference.uri }}
            opacity={opacity}
            transform={referenceTransform}
            locked={locked}
            mirrored={mirrored}
            resetKey={resetKey}
          />
        ) : null}

        {hasPermission && gridEnabled ? <GridOverlay /> : null}

        {camera.error || (startupError && !camera.isReady) || (!device && hasPermission) ? (
          <Pressable accessibilityRole="button" style={styles.errorBanner} onPress={retryCamera}>
            <Text style={styles.errorText} numberOfLines={3}>
              {camera.error ??
                startupError ??
                `No ${facing === 'back' ? 'rear' : 'front'} camera available.`}
            </Text>
            <Text style={styles.errorDismiss}>Tap to retry</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={{ paddingBottom: insets.bottom }}>
        {camera.hasPermission ? (
          <>
            {device?.position === 'back' ? (
              <LensSelector
                options={rear.options.map(({ device: lens, label }) => ({ id: lens.id, label }))}
                selectedId={device.id}
                disabled={
                  photoBusy ||
                  sceneBusy ||
                  sceneTest !== 'off' ||
                  nativeCameraBusy ||
                  (!camera.isReady && !camera.error && !startupError)
                }
                onSelect={selectLens}
              />
            ) : null}
            <RecipeStrip
              selected={recipe}
              disabled={photoBusy || nativeCameraBusy || sceneBusy || sceneTest !== 'off'}
              nativePreview={nativePreview}
              direct={!reference}
              cameraLabel={
                device?.position === 'front'
                  ? 'Front'
                  : rear.options.length > 1
                    ? undefined
                    : device && isLogicalLens(device)
                      ? 'Rear auto'
                      : rear.options[0]?.label
              }
              onUseNativePreview={useNativePreview}
              onSelect={(selected) => {
                if (selected !== 'original') setHdrEnabled(false);
                setRecipe(selected);
              }}
            />
            <CameraControls
              hasReference={Boolean(reference)}
              opacity={opacity}
              flash={flash}
              flashAvailable={sceneTest === 'off' && !sceneBusy && camera.device?.hasFlash === true}
              flipAvailable={
                sceneTest === 'off' && !sceneBusy && (facing === 'back' ? Boolean(front) : true)
              }
              locked={locked}
              mirrored={mirrored}
              isCapturing={photoBusy || camera.isCapturing}
              isReady={camera.isReady && !nativeCameraBusy && !sceneBusy}
              onCycleFlash={handleCycleFlash}
              onToggleLock={handleToggleLock}
              onToggleMirror={handleToggleMirror}
              onResetOverlay={handleResetOverlay}
              onFlipCamera={handleFlipCamera}
              onShutter={handleCapture}
            />
          </>
        ) : (
          <View style={styles.permissionCard}>
            <Text style={styles.permissionTitle}>Camera access is off</Text>
            <Text style={styles.permissionBody}>
              RawPose needs camera access to show the viewfinder and take photos.
            </Text>
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [styles.permissionButton, pressed && styles.pressed]}
              onPress={() => {
                if (camera.canRequestPermission) {
                  void camera.requestPermission();
                } else {
                  void Linking.openSettings();
                }
              }}
            >
              <Text style={styles.permissionButtonLabel}>
                {camera.canRequestPermission ? 'Allow camera' : 'Open settings'}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  preview: { flex: 1, overflow: 'hidden', backgroundColor: colors.black },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  loadingLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  errorBanner: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: colors.scrimStrong,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.danger,
    padding: spacing.md,
    gap: spacing.xxs,
  },
  errorText: {
    ...typography.label,
    color: colors.textPrimary,
  },
  errorDismiss: {
    ...typography.caption,
    color: colors.danger,
  },
  permissionCard: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  permissionTitle: {
    ...typography.title,
    color: colors.textPrimary,
  },
  permissionBody: {
    ...typography.body,
    color: colors.textSecondary,
  },
  permissionButton: {
    marginTop: spacing.xs,
    minHeight: 48,
    backgroundColor: colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.65 },
  permissionButtonLabel: {
    ...typography.label,
    color: colors.ink,
  },
});
