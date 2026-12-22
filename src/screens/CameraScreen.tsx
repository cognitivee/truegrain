import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera } from 'react-native-vision-camera';

import { CameraControls } from '@/components/CameraControls';
import { GhostOverlay } from '@/components/GhostOverlay';
import { GridOverlay } from '@/components/GridOverlay';
import { TopToolbar } from '@/components/TopToolbar';
import { useProCamera } from '@/hooks/useProCamera';
import { colors, overlay as overlayTokens, spacing, typography } from '@/theme';
import type { CameraFacing, FlashMode, OverlayTransform } from '@/types/camera';
import type { ComparisonCapture } from '@/types/media';
import type { RootStackParamList } from '@/types/navigation';

type CameraScreenProps = NativeStackScreenProps<RootStackParamList, 'Camera'>;

const FLASH_ORDER: readonly FlashMode[] = ['off', 'auto', 'on'];

export function CameraScreen({ route, navigation }: CameraScreenProps) {
  const { reference } = route.params;
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();

  const [facing, setFacing] = useState<CameraFacing>('back');
  const [flash, setFlash] = useState<FlashMode>('off');
  const [hdrEnabled, setHdrEnabled] = useState(false);
  const [gridEnabled, setGridEnabled] = useState(true);
  const [locked, setLocked] = useState(false);
  const [mirrored, setMirrored] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [nativeCameraBusy, setNativeCameraBusy] = useState(false);

  const opacity = useSharedValue<number>(overlayTokens.defaultOpacity);
  const referenceTransform = useSharedValue<OverlayTransform>({
    translateX: 0,
    translateY: 0,
    scale: 1,
    rotation: 0,
  });
  const camera = useProCamera({
    facing,
    flash,
    hdrEnabled,
    isActive: isFocused,
  });

  const [referenceViewport, setReferenceViewport] = useState({ width: 0, height: 0 });

  const zoomOrigin = useSharedValue(1);
  const { canRequestPermission, hasPermission, requestPermission } = camera;

  useEffect(() => {
    if (isFocused && !hasPermission && canRequestPermission) {
      void requestPermission();
    }
  }, [canRequestPermission, hasPermission, isFocused, requestPermission]);

  const handleCapture = useCallback(async () => {
    const transformAtShutter = referenceTransform.value;
    const mirroredAtShutter = mirrored;

    try {
      const photo = await camera.capture();
      const capture: ComparisonCapture = {
        ...photo,
        referenceTransform: transformAtShutter,
        referenceMirrored: mirroredAtShutter,
        referenceViewport,
      };
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      navigation.navigate('Compare', { reference, capture });
    } catch (cause) {
      Alert.alert(
        'Shot failed',
        cause instanceof Error ? cause.message : 'The camera did not return a photo.',
      );
    }
  }, [camera, mirrored, navigation, reference, referenceTransform, referenceViewport]);

  const handleNativeCamera = useCallback(async () => {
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
          mirrored: facing === 'front',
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
      setNativeCameraBusy(false);
    }
  }, [facing, mirrored, navigation, reference, referenceTransform]);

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
    setFacing((current) => (current === 'back' ? 'front' : 'back'));
  }, []);

  const handleResetOverlay = useCallback(() => {
    setResetKey((current) => current + 1);
  }, []);

  const zoomGesture = Gesture.Pinch()
    .enabled(locked)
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
          hdrSupported={camera.hdrSupport === 'supported'}
          onToggleHdr={() => setHdrEnabled((current) => !current)}
          onNativeCamera={handleNativeCamera}
          nativeCameraBusy={nativeCameraBusy}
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
            {camera.device && hasPermission ? (
              <Camera
                style={StyleSheet.absoluteFill}
                device={camera.device}
                resizeMode="cover"
                {...camera.bindings}
              />
            ) : hasPermission ? (
              <View style={styles.loading}>
                <ActivityIndicator color={colors.accent} />
                <Text style={styles.loadingLabel}>Starting camera…</Text>
              </View>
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

        {camera.error ? (
          <Pressable accessibilityRole="button" style={styles.errorBanner} onPress={camera.clearError}>
            <Text style={styles.errorText} numberOfLines={3}>
              {camera.error}
            </Text>
            <Text style={styles.errorDismiss}>Tap to dismiss</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={{ paddingBottom: insets.bottom }}>
        {camera.hasPermission ? (
          <CameraControls
            opacity={opacity}
            flash={flash}
            locked={locked}
            mirrored={mirrored}
            isCapturing={camera.isCapturing}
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
