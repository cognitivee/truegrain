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

import { CameraControls } from '@/components/CameraControls';
import { GhostOverlay } from '@/components/GhostOverlay';
import { GridOverlay } from '@/components/GridOverlay';
import { LensSelector } from '@/components/LensSelector';
import { TopToolbar } from '@/components/TopToolbar';
import { useCameraDiagnostics } from '@/hooks/useCameraDiagnostics';
import { useProCamera } from '@/hooks/useProCamera';
import { colors, overlay as overlayTokens, spacing, typography } from '@/theme';
import type { CameraFacing, FlashMode, OverlayTransform } from '@/types/camera';
import type { ComparisonCapture } from '@/types/media';
import type { RootStackParamList } from '@/types/navigation';
import { photoHdrStatus } from '@/utils/photoHdr';
import { snapshotReference } from '@/utils/comparisonGeometry';

type CameraScreenProps = NativeStackScreenProps<RootStackParamList, 'Camera'>;

function subscribeToAppState(notify: () => void) {
  const listener = AppState.addEventListener('change', notify);
  return () => listener.remove();
}

const isAppInForeground = () => AppState.currentState === 'active';

const FLASH_ORDER: readonly FlashMode[] = ['off', 'auto', 'on'];

export function CameraScreen({ route, navigation }: CameraScreenProps) {
  const { reference } = route.params;
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const isForeground = useSyncExternalStore(subscribeToAppState, isAppInForeground);

  const [facing, setFacing] = useState<CameraFacing>('back');
  const [rearId, setRearId] = useState<string>();
  const [flash, setFlash] = useState<FlashMode>('off');
  const [hdrEnabled, setHdrEnabled] = useState(false);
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
  const camera = useProCamera({
    facing,
    rearId,
    hdrEnabled,
    isActive: isFocused && isForeground && !nativeCameraBusy,
  });

  const [referenceViewport, setReferenceViewport] = useState({ width: 0, height: 0 });

  const zoomOrigin = useSharedValue(1);
  const { canRequestPermission, hasPermission, requestPermission } = camera;

  const diagnostics = useCameraDiagnostics(hasPermission);
  const hdr = photoHdrStatus(
    camera.hdrSupported, hdrEnabled, camera.sessionHdrEnabled,
    Platform.OS === 'android',
    diagnostics.modes.find(({ id }) => id === camera.device?.id),
  );
  const controlsBusy = camera.isCapturing || nativeCameraBusy;

  useEffect(() => {
    if (isFocused && isForeground && !nativeCameraBusy && !hasPermission && canRequestPermission) {
      void requestPermission();
    }
  }, [canRequestPermission, hasPermission, isFocused, isForeground, nativeCameraBusy, requestPermission]);

  useEffect(() => {
    if (!isFocused || !hasPermission || camera.device) return;
    const timer = setTimeout(() => setDiscoveryTimedOut(true), 8000);
    return () => clearTimeout(timer);
  }, [camera.device, hasPermission, isFocused]);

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
      Alert.alert('Shot failed', cause instanceof Error ? cause.message : 'The camera did not return a photo.');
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
          uri: asset.uri, width: asset.width, height: asset.height,
          capturedAt: Date.now(), mirrored: false, ...placement,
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

  const handleCycleFlash = useCallback(() => {
    setFlash((current) => {
      const index = FLASH_ORDER.indexOf(current);
      return FLASH_ORDER[(index + 1) % FLASH_ORDER.length] ?? 'off';
    });
  }, []);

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
    setFacing(camera.device?.position === 'front' ? 'back' : 'front');
  }, [camera]);

  const handleResetOverlay = useCallback(() => {
    setResetKey((current) => current + 1);
  }, []);

  const zoomBounds = camera.zoomBounds;
  const zoomAvailable = zoomBounds !== undefined && zoomBounds.max > zoomBounds.min;
  const zoomGesture = Gesture.Pinch()
    .runOnJS(true)
    .enabled(locked && zoomAvailable && camera.isReady && !controlsBusy)
    .onStart(() => { zoomOrigin.value = camera.readZoom(); })
    .onUpdate((event) => camera.setZoom(zoomOrigin.value * event.scale));

  const noCamera = !camera.device && discoveryTimedOut;
  const lensOptions = camera.lenses.rear.map((device, index) => {
    const label = `Rear ${index + 1}${device.isVirtualDevice ? ' auto' : ''}`;
    return { id: device.id, label };
  });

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
            camera.retryCamera();
            setHdrEnabled((current) => !current);
          }}
          onNativeCamera={handleNativeCamera}
          nativeCameraBusy={nativeCameraBusy}
          nativeCameraDisabled={camera.isCapturing}
        />
      </View>

      <View
        style={styles.preview}
        onLayout={({ nativeEvent: { layout: { width, height } } }) => {
          setReferenceViewport({ width, height });
        }}
      >
        <GestureDetector gesture={zoomGesture}>
          <View style={StyleSheet.absoluteFill}>
            {camera.preview ? (
              <NativePreviewView
                key={camera.preview.id}
                style={StyleSheet.absoluteFill}
                previewOutput={camera.preview.previewOutput}
                implementationMode="compatible"
                resizeMode="cover"
                onPreviewStarted={callback(camera.preview.onPreviewStarted)}
                onPreviewStopped={callback(camera.preview.onPreviewStopped)}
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

        {hasPermission && !camera.isReady && !camera.error && !noCamera && isFocused && !nativeCameraBusy ? (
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
          <Pressable accessibilityRole="button" style={styles.errorBanner} onPress={camera.retryCamera}>
            <Text style={styles.errorText} numberOfLines={3}>
              {camera.error}
            </Text>
            <Text style={styles.errorDismiss}>Retry camera</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={{ paddingBottom: insets.bottom }}>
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
                  if (locked && !controlsBusy) camera.setZoom(camera.readZoom() * (
                    nativeEvent.actionName === 'increment' ? 1.25 : 0.8
                  ));
                }}
                style={styles.loadingLabel}
              >
                {Number(zoomBounds.min.toFixed(2))}–{Number(zoomBounds.max.toFixed(2))}×
              </Text>
            ) : null}
            {diagnostics.canExport ? (
              <Pressable accessibilityRole="button" onPress={exportDiagnostics} style={styles.diagnosticButton}>
                <Text style={styles.loadingLabel}>Diagnostics</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {camera.device?.position === 'back' ? (
          <LensSelector
            options={lensOptions}
            selectedId={camera.device.id}
            disabled={controlsBusy}
            onSelect={(id) => {
              if (takingPhoto.current || id === camera.device?.id) return;
              camera.retryCamera();
              setRearId(id);
            }}
          />
        ) : null}
        {camera.hasPermission ? (
          <CameraControls
            opacity={opacity}
            flash={flash}
            locked={locked}
            mirrored={mirrored}
            isCapturing={camera.isCapturing}
            flashSupported={camera.device?.hasFlash === true}
            canFlip={camera.lenses.front !== undefined && camera.lenses.rear.length > 0}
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
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  loadingLabel: {
    ...typography.label,
    color: colors.textSecondary,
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
