import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  AppState,
  Alert,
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
import { callback } from 'react-native-nitro-modules';
import { NativePreviewView } from 'react-native-vision-camera';

import { Camera2Options } from '@/components/Camera2Options';
import { CameraControls } from '@/components/CameraControls';
import { GhostOverlay } from '@/components/GhostOverlay';
import { GridOverlay } from '@/components/GridOverlay';
import { LensSelector } from '@/components/LensSelector';
import { TopToolbar } from '@/components/TopToolbar';
import { useCamera2 } from '@/hooks/useCamera2';
import { useCameraDiagnostics } from '@/hooks/useCameraDiagnostics';
import { useProCamera } from '@/hooks/useProCamera';
import { colors, overlay as overlayTokens, spacing, typography } from '@/theme';
import type { CameraFacing, FlashMode, OverlayTransform } from '@/types/camera';
import type { PhotoEngine } from '@/types/cameraEngine';
import type { ComparisonCapture } from '@/types/media';
import type { RootStackParamList } from '@/types/navigation';
import { camera2LensLabel } from '@/utils/camera2Inventory';
import { photoHdrStatus } from '@/utils/photoHdr';
import { snapshotReference } from '@/utils/comparisonGeometry';

type CameraScreenProps = NativeStackScreenProps<RootStackParamList, 'Camera'>;

function subscribeToAppState(notify: () => void) {
  const listener = AppState.addEventListener('change', notify);
  return () => listener.remove();
}

const isAppInForeground = () => AppState.currentState === 'active';

type Engine = 'vision' | 'camera2';

const FLASH_ORDER: readonly FlashMode[] = ['off', 'auto', 'on'];

export function CameraScreen({ route, navigation }: CameraScreenProps) {
  const { reference } = route.params;
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const isForeground = useSyncExternalStore(subscribeToAppState, isAppInForeground);

  const [facing, setFacing] = useState<CameraFacing>('back');
  const [engine, setEngine] = useState<Engine>('vision');
  const [optionsVisible, setOptionsVisible] = useState(false);
  const [visionRearId, setVisionRearId] = useState<string>();
  const [camera2Ids, setCamera2Ids] = useState<Partial<Record<CameraFacing, string>>>({});
  const [engineMessage, setEngineMessage] = useState<string>();
  const [flash, setFlash] = useState<FlashMode>('off');
  const [requestedHdr, setRequestedHdr] = useState({ vision: false, camera2: false });
  const hdrEnabled = requestedHdr[engine];
  const [gridEnabled, setGridEnabled] = useState(true);
  const [locked, setLocked] = useState(false);
  const [mirrored, setMirrored] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [nativeCameraBusy, setNativeCameraBusy] = useState(false);
  const [discoveryTimedOut, setDiscoveryTimedOut] = useState(false);
  const takingPhoto = useRef(false);

  const opacity = useSharedValue<number>(overlayTokens.defaultOpacity);
  const referenceTransform = useSharedValue<OverlayTransform>({
    translateX: 0,
    translateY: 0,
    scale: 1,
    rotation: 0,
  });
  const live = isFocused && isForeground && !nativeCameraBusy;
  const vision = useProCamera({
    facing,
    rearId: visionRearId,
    hdrEnabled: requestedHdr.vision,
    isActive: live && engine === 'vision',
  });
  const onCamera2Failure = useCallback((message: string) => {
    setEngineMessage(`${message}. Switching to VisionCamera.`);
    setOptionsVisible(false);
    setFlash('off');
    setEngine('vision');
  }, []);
  const camera2 = useCamera2({
    facing,
    preferredId: camera2Ids[facing],
    hdr: requestedHdr.camera2,
    active: live && vision.hasPermission && engine === 'camera2',
    onFailure: onCamera2Failure,
  });
  const usingCamera2 = engine === 'camera2';
  const selectedCamera = usingCamera2 ? camera2.device : vision.device;
  const camera: PhotoEngine = usingCamera2 ? camera2 : vision;

  const [referenceViewport, setReferenceViewport] = useState({ width: 0, height: 0 });
  const zoomOrigin = useSharedValue(1);
  const { canRequestPermission, hasPermission, requestPermission } = vision;

  const diagnostics = useCameraDiagnostics(hasPermission);
  const camera2HdrBlocked = flash !== 'off' || camera2.controls.torch || camera2.controls.aeLocked;
  const hdr =
    usingCamera2 && camera2.hdrSupported
      ? {
          label: 'Scene HDR',
          status: !hdrEnabled
            ? 'Off'
            : camera2HdrBlocked
              ? 'Requires automatic AE and flash off'
              : camera2.sessionHdrEnabled === true
                ? 'Last request confirmed'
                : camera2.sessionHdrEnabled === false
                  ? 'Last request declined'
                  : 'On next shot',
          canToggle: true,
        }
      : photoHdrStatus(
          !usingCamera2 && camera.hdrSupported,
          hdrEnabled,
          camera.sessionHdrEnabled,
          Platform.OS === 'android',
          diagnostics.modes.find(({ id }) => id === selectedCamera?.id) ??
            (usingCamera2 && camera2.device
              ? {
                  sceneHdr: camera2.device.sceneHdr,
                  extensionHdr: null,
                  jpegR: camera2.device.jpegR,
                }
              : undefined),
        );
  const controlsBusy = camera.isCapturing || nativeCameraBusy;
  useEffect(() => {
    if (isFocused && isForeground && !nativeCameraBusy && !hasPermission && canRequestPermission) {
      void requestPermission();
    }
  }, [
    canRequestPermission,
    hasPermission,
    isFocused,
    isForeground,
    nativeCameraBusy,
    requestPermission,
  ]);

  useEffect(() => {
    if (!isFocused || !hasPermission || usingCamera2 || vision.device) return;
    const timer = setTimeout(() => setDiscoveryTimedOut(true), 8000);
    return () => clearTimeout(timer);
  }, [vision.device, hasPermission, isFocused, usingCamera2]);

  const handleCapture = useCallback(async () => {
    if (takingPhoto.current || !camera.isReady) return;
    takingPhoto.current = true;
    const placement = snapshotReference(referenceTransform.value, mirrored, referenceViewport);
    try {
      const photo = await camera.capture(flash);
      if (!photo) return;
      const capture: ComparisonCapture = { ...photo, ...placement };
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      navigation.navigate('Compare', { reference, capture });
    } catch (cause) {
      Alert.alert(
        'Shot failed',
        cause instanceof Error ? cause.message : 'The camera did not return a photo.',
      );
    } finally {
      takingPhoto.current = false;
    }
  }, [camera, flash, mirrored, navigation, reference, referenceTransform, referenceViewport]);

  const handleNativeCamera = useCallback(async () => {
    if (takingPhoto.current) return;
    takingPhoto.current = true;
    setNativeCameraBusy(true);
    const placement = snapshotReference(referenceTransform.value, mirrored);
    try {
      await camera.suspend();
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Camera access is off', 'Allow camera access in Settings to take a photo.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 1,
        exif: false,
      });

      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) throw new Error('The native camera returned no image.');
      navigation.navigate('Compare', {
        reference,
        capture: {
          uri: asset.uri,
          width: asset.width,
          height: asset.height,
          capturedAt: Date.now(),
          mirrored: false,
          ...placement,
        },
      });
    } catch (cause) {
      Alert.alert(
        'Native camera unavailable',
        cause instanceof Error ? cause.message : 'The system camera app could not be opened.',
      );
    } finally {
      takingPhoto.current = false;
      setNativeCameraBusy(false);
    }
  }, [camera, mirrored, navigation, reference, referenceTransform]);

  const exportDiagnostics = async () => {
    try {
      await diagnostics.exportDiagnostics();
      Alert.alert('Camera diagnostics exported', 'Read the RawPoseCamera tag with ADB logcat.');
    } catch {
      Alert.alert('Diagnostics unavailable', 'The camera report could not be exported.');
    }
  };

  const flashOptions = usingCamera2
    ? FLASH_ORDER.filter(
        (mode) =>
          mode === 'off' ||
          (mode === 'auto' ? camera2.device?.autoFlash : camera2.device?.hasFlash),
      )
    : FLASH_ORDER;
  const flashSupported = usingCamera2 ? flashOptions.length > 1 : vision.device?.hasFlash === true;
  const handleCycleFlash = () => {
    setFlash(
      (current) => flashOptions[(flashOptions.indexOf(current) + 1) % flashOptions.length] ?? 'off',
    );
  };

  const toggleEngine = () => {
    if (takingPhoto.current || !live || !hasPermission) return;
    setEngineMessage(undefined);
    setFlash('off');
    setEngine(usingCamera2 ? 'vision' : 'camera2');
  };

  const discoverCamera2 = async (additional: boolean) => {
    try {
      await camera2.discover(additional, true);
    } catch {
      Alert.alert('Camera discovery unavailable', 'Keep RawPose in the foreground and try again.');
    }
  };

  const handleToggleLock = useCallback(() => {
    void Haptics.selectionAsync();
    setLocked((current) => !current);
  }, []);

  const handleToggleMirror = useCallback(() => {
    setMirrored((current) => !current);
  }, []);

  const handleFlipCamera = useCallback(() => {
    if (takingPhoto.current) return;
    camera.retryCamera();
    setFacing((current) => (current === 'back' ? 'front' : 'back'));
  }, [camera]);

  const handleResetOverlay = useCallback(() => {
    setResetKey((current) => current + 1);
  }, []);

  const zoomBounds = camera.zoomBounds;
  const zoomAvailable = zoomBounds !== undefined && zoomBounds.max > zoomBounds.min;
  const zoomGesture = Gesture.Pinch()
    .runOnJS(true)
    .enabled(locked && zoomAvailable && camera.isReady && !controlsBusy)
    .onStart(() => {
      zoomOrigin.value = camera.readZoom();
    })
    .onUpdate((event) => camera.setZoom(zoomOrigin.value * event.scale));

  const focusGesture = Gesture.Tap()
    .runOnJS(true)
    .enabled(
      usingCamera2 &&
        locked &&
        camera2.isReady &&
        camera2.device?.tapFocus === true &&
        !camera2.controls.afLocked &&
        !controlsBusy,
    )
    .onEnd((event, success) => {
      if (success) camera2.focus(event.x, event.y);
    });
  const previewGestures = Gesture.Exclusive(zoomGesture, focusGesture);

  const noCamera = !usingCamera2 && !vision.device && discoveryTimedOut;
  const lensOptions = usingCamera2
    ? camera2.rear.map((device, index) => ({
        id: device.id,
        label: `${camera2LensLabel(device, index)}${device.public ? '' : ' extra'}`,
      }))
    : vision.lenses.rear.map((device, index) => ({
        id: device.id,
        label: `Rear ${index + 1}${device.isVirtualDevice ? ' auto' : ''}`,
      }));
  const canFlip = usingCamera2
    ? camera2.front !== undefined && camera2.rear.length > 0
    : vision.lenses.front !== undefined && vision.lenses.rear.length > 0;

  return (
    <View style={[styles.screen, { paddingLeft: insets.left, paddingRight: insets.right }]}>
      <StatusBar style="light" hidden={false} />

      <View style={{ paddingTop: insets.top }}>
        <TopToolbar
          onBack={() => navigation.goBack()}
          gridEnabled={gridEnabled}
          onToggleGrid={() => setGridEnabled((current) => !current)}
          hdr={hdr}
          hdrLocked={controlsBusy}
          onToggleHdr={() => {
            if (takingPhoto.current) return;
            if (!usingCamera2) camera.retryCamera();
            setRequestedHdr((current) => ({ ...current, [engine]: !current[engine] }));
          }}
          onNativeCamera={handleNativeCamera}
          nativeCameraBusy={nativeCameraBusy}
          nativeCameraDisabled={camera.isCapturing}
        />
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
        <GestureDetector gesture={previewGestures}>
          <View style={StyleSheet.absoluteFill}>
            {usingCamera2 ? (
              camera2.preview
            ) : vision.preview ? (
              <NativePreviewView
                key={vision.preview.id}
                style={StyleSheet.absoluteFill}
                previewOutput={vision.preview.previewOutput}
                implementationMode="compatible"
                resizeMode="cover"
                onPreviewStarted={callback(vision.preview.onPreviewStarted)}
                onPreviewStopped={callback(vision.preview.onPreviewStopped)}
              />
            ) : null}
          </View>
        </GestureDetector>

        <GhostOverlay
          source={{ uri: reference.uri }}
          opacity={opacity}
          transform={referenceTransform}
          locked={locked}
          mirrored={mirrored}
          resetKey={resetKey}
        />

        {hasPermission && gridEnabled ? <GridOverlay /> : null}

        {hasPermission &&
        !camera.isReady &&
        !camera.error &&
        !noCamera &&
        isFocused &&
        !nativeCameraBusy ? (
          <View pointerEvents="none" style={styles.loading} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.accent} />
            <Text style={styles.loadingLabel}>Starting camera…</Text>
          </View>
        ) : null}

        {noCamera ? (
          <View style={styles.errorBanner} accessibilityLiveRegion="polite">
            <Text style={styles.errorText}>No in-app camera was found. Try the system camera.</Text>
          </View>
        ) : null}

        {camera.error ? (
          <Pressable
            accessibilityRole="button"
            style={styles.errorBanner}
            onPress={camera.retryCamera}
          >
            <Text style={styles.errorText} numberOfLines={3}>
              {camera.error}
            </Text>
            <Text style={styles.errorDismiss}>Retry camera</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={{ paddingBottom: insets.bottom }}>
        {camera2.available && hasPermission ? (
          <View style={styles.cameraStatus}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: controlsBusy }}
              disabled={controlsBusy}
              onPress={toggleEngine}
              style={styles.diagnosticButton}
            >
              <Text style={styles.loadingLabel}>
                {usingCamera2 ? 'Use VisionCamera' : 'Try Camera2'}
              </Text>
            </Pressable>
            {usingCamera2 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: controlsBusy }}
                disabled={controlsBusy}
                onPress={() => setOptionsVisible(true)}
                style={styles.diagnosticButton}
              >
                <Text style={styles.loadingLabel}>Camera2 options</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {usingCamera2 && selectedCamera ? (
          <Text accessibilityLiveRegion="polite" style={styles.modeMessage}>
            {camera2.evidence === 'jpeg'
              ? 'JPEG saved on this input'
              : camera2.evidence === 'preview'
                ? 'Preview verified'
                : camera2.evidence === 'opened'
                  ? 'Device opened'
                  : 'Characteristics available'}
          </Text>
        ) : null}
        {engineMessage ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss camera message"
            onPress={() => setEngineMessage(undefined)}
          >
            <Text accessibilityLiveRegion="polite" style={styles.modeMessage}>
              {engineMessage}
            </Text>
          </Pressable>
        ) : null}
        {diagnostics.canExport || zoomAvailable ? (
          <View style={styles.cameraStatus}>
            {zoomAvailable ? (
              <Text
                accessibilityRole="adjustable"
                accessibilityLabel="Camera zoom"
                accessibilityHint="Lock the reference to zoom by pinching"
                accessibilityState={{ disabled: !locked || controlsBusy || !camera.isReady }}
                accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                onAccessibilityAction={({ nativeEvent }) => {
                  if (locked && !controlsBusy)
                    camera.setZoom(
                      camera.readZoom() * (nativeEvent.actionName === 'increment' ? 1.25 : 0.8),
                    );
                }}
                style={styles.loadingLabel}
              >
                {Number(zoomBounds.min.toFixed(2))}–{Number(zoomBounds.max.toFixed(2))}×
              </Text>
            ) : null}
            {diagnostics.canExport ? (
              <Pressable
                accessibilityRole="button"
                onPress={exportDiagnostics}
                style={styles.diagnosticButton}
              >
                <Text style={styles.loadingLabel}>Diagnostics</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {selectedCamera?.position === 'back' ? (
          <LensSelector
            options={lensOptions}
            selectedId={selectedCamera.id}
            disabled={controlsBusy}
            onSelect={(id) => {
              if (takingPhoto.current || id === selectedCamera.id) return;
              setFlash('off');
              camera.retryCamera();
              if (usingCamera2) setCamera2Ids((current) => ({ ...current, back: id }));
              else setVisionRearId(id);
            }}
          />
        ) : null}
        {vision.hasPermission ? (
          <CameraControls
            opacity={opacity}
            flash={flash}
            locked={locked}
            mirrored={mirrored}
            isCapturing={camera.isCapturing}
            flashSupported={flashSupported}
            canFlip={canFlip}
            switchingDisabled={controlsBusy}
            isReady={camera.isReady}
            onCycleFlash={handleCycleFlash}
            onToggleLock={handleToggleLock}
            onToggleMirror={handleToggleMirror}
            onResetOverlay={handleResetOverlay}
            onFlipCamera={handleFlipCamera}
            onShutter={handleCapture}
          />
        ) : (
          <View style={styles.permissionCard}>
            <Text style={styles.permissionTitle}>Camera access is off</Text>
            <Text style={styles.permissionBody}>
              RawPose needs the camera to show the live preview behind your reference.
            </Text>
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [styles.permissionButton, pressed && styles.pressed]}
              onPress={() => {
                if (vision.canRequestPermission) {
                  void vision.requestPermission();
                } else {
                  void Linking.openSettings();
                }
              }}
            >
              <Text style={styles.permissionButtonLabel}>
                {vision.canRequestPermission ? 'Allow camera' : 'Open settings'}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
      {usingCamera2 ? (
        <Camera2Options
          visible={optionsVisible}
          onClose={() => setOptionsVisible(false)}
          onScan={() => {
            void discoverCamera2(true);
          }}
          onRefreshPublic={() => {
            void discoverCamera2(false);
          }}
          scanning={camera2.busy}
          ready={camera2.isReady && !controlsBusy}
          device={camera2.device}
          additional={camera2.additional}
          statusFor={camera2.statusFor}
          onSelectInput={(input) => {
            setFlash('off');
            setCamera2Ids((current) => ({ ...current, [input.position]: input.id }));
            setFacing(input.position);
            setOptionsVisible(false);
          }}
          controls={camera2.controls}
          onControls={camera2.updateSettings}
          resolution={camera2.selectedResolution}
          onResolution={camera2.setResolution}
        />
      ) : null}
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
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  loadingLabel: {
    ...typography.label,
    color: colors.textSecondary,
  },
  modeMessage: {
    ...typography.caption,
    color: colors.textSecondary,
    backgroundColor: colors.hud,
    paddingHorizontal: spacing.md,
  },
  cameraStatus: {
    backgroundColor: colors.hud,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  diagnosticButton: { minHeight: 44, justifyContent: 'center' },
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
