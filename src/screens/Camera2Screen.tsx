import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Camera2Preview,
  type Camera2PreviewHandle,
} from '../../modules/rawpose-camera-diagnostics/Camera2Preview';
import { CameraControls } from '@/components/CameraControls';
import { GhostOverlay } from '@/components/GhostOverlay';
import { GridOverlay } from '@/components/GridOverlay';
import { RecipeStrip } from '@/components/RecipeStrip';
import { exportFilm } from '@/film/exportFilm';
import type { RecipeId } from '@/film/recipes';
import { colors, overlay, spacing } from '@/theme';
import type { OverlayTransform } from '@/types/camera';
import type { Capture } from '@/types/media';
import type { RootStackParamList } from '@/types/navigation';
import { camera2CaptureIsValid } from '@/utils/camera2Capture';
import { camera2Inventory, type Camera2Candidate } from '@/utils/camera2Inventory';

const diagnostics = requireOptionalNativeModule<{
  discoverCamera2CandidatesAsync(): Promise<Camera2Candidate[]>;
}>('RawPoseCameraDiagnostics');
type Props = NativeStackScreenProps<RootStackParamList, 'Camera2'>;

export function Camera2Screen({ route, navigation }: Props) {
  const { reference } = route.params;
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [candidates, setCandidates] = useState<Camera2Candidate[]>([]);
  const [id, setId] = useState<string>();
  const [enabled, setEnabled] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string>();
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [frames, setFrames] = useState<Record<string, boolean>>({});
  const [jpegs, setJpegs] = useState<Record<string, boolean>>({});
  const [recipe, setRecipe] = useState<RecipeId>('original');
  const [locked, setLocked] = useState(false);
  const [mirrored, setMirrored] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [available, setAvailable] = useState({ width: 0, height: 0 });
  const [aspectRatio, setAspectRatio] = useState(3 / 4);
  const preview = useRef<Camera2PreviewHandle>(null);
  const captureBusy = useRef(false);
  const initialScan = useRef(false);
  const opacity = useSharedValue<number>(overlay.defaultOpacity);
  const transform = useSharedValue<OverlayTransform>({
    translateX: 0,
    translateY: 0,
    scale: 1,
    rotation: 0,
  });
  const active = focused && foreground && enabled;
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') setReady(false);
      setForeground(state === 'active');
    });
    return () => sub.remove();
  }, []);
  useFocusEffect(useCallback(() => () => setReady(false), []));

  const scan = async () => {
    if (scanning || busy || !focused || !foreground) return;
    setScanning(true);
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted)
        throw new Error('Camera permission is required. Enable it in system settings.');
      if (!diagnostics) throw new Error('Camera2 module unavailable.');
      const found = await diagnostics.discoverCamera2CandidatesAsync();
      setCandidates(camera2Inventory(found).candidates);
      setId((current) => camera2Inventory(found, current).selected?.id);
      if (!found.length) setError('No queryable Camera2 IDs found.');
      else setError(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Camera discovery failed.');
    } finally {
      setScanning(false);
    }
  };
  useEffect(() => {
    if (focused && foreground && !initialScan.current) {
      initialScan.current = true;
      void scan();
    }
    // Discovery is initiated once; retries are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, foreground]);
  const select = (next: string) => {
    if (busy || next === id) return;
    setReady(false);
    setError(undefined);
    setEnabled(true);
    setId(next);
  };
  const retry = () => {
    setReady(false);
    setError(undefined);
    setEnabled(false);
    // Force a real inactive prop update; the native controller still waits for onClosed.
    requestAnimationFrame(() => setEnabled(true));
  };
  const capture = useCallback(async () => {
    if (captureBusy.current || !ready || !active || !preview.current || !id) return;
    captureBusy.current = true;
    setBusy(true);
    const referenceTransform = transform.value;
    try {
      const result = await preview.current.captureAsync();
      if (!camera2CaptureIsValid(result, id))
        throw new Error('Camera2 returned an invalid JPEG or the wrong camera ID.');
      setJpegs((previous) => ({ ...previous, [id]: true }));
      let photo: Capture = {
        uri: result.uri,
        width: result.width,
        height: result.height,
        capturedAt: Date.now(),
        mirrored: false,
        mimeType: 'image/jpeg',
      };
      if (recipe !== 'original') {
        try {
          photo = await exportFilm(photo, recipe);
        } catch (cause) {
          Alert.alert(
            'Original photo retained',
            cause instanceof Error ? cause.message : 'Recipe export failed.',
          );
        }
      }
      if (navigation.isFocused())
        navigation.navigate('Compare', {
          reference,
          capture: {
            ...photo,
            referenceTransform,
            referenceMirrored: mirrored,
            referenceViewport: viewport,
          },
        });
    } catch (cause) {
      Alert.alert(
        'Shot failed',
        cause instanceof Error ? cause.message : 'Camera2 capture failed.',
      );
    } finally {
      captureBusy.current = false;
      setBusy(false);
    }
  }, [active, id, mirrored, navigation, ready, recipe, reference, transform, viewport]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" onPress={navigation.goBack}>
          <Text style={styles.text}>Back</Text>
        </Pressable>
        <Text style={styles.text}>Camera2 experimental</Text>
        <Pressable
          accessibilityRole="button"
          disabled={scanning || busy}
          onPress={() => void scan()}
        >
          <Text style={styles.text}>{scanning ? 'Scanning…' : 'Scan IDs'}</Text>
        </Pressable>
      </View>
      <Text style={styles.note}>
        Camera availability is confirmed when its preview starts. Flash, zoom, focus and HDR
        unavailable.
      </Text>
      <ScrollView horizontal style={styles.candidates} contentContainerStyle={styles.row}>
        {candidates.map((candidate) => (
          <Pressable
            key={candidate.id}
            disabled={busy}
            accessibilityRole="button"
            accessibilityState={{ selected: id === candidate.id }}
            onPress={() => select(candidate.id)}
            style={[styles.candidate, id === candidate.id && styles.selected]}
          >
            <Text style={styles.text}>
              ID {candidate.id} ·{' '}
              {candidate.facing === 1 ? 'rear' : candidate.facing === 0 ? 'front' : 'other'}
              {candidate.logical ? ' · logical' : ''}
              {candidate.focalMm ? ` · ${candidate.focalMm.toFixed(1)}mm` : ''}
            </Text>
            <Text style={styles.note}>
              {frames[candidate.id] ? 'Frame seen' : 'Unverified'} ·{' '}
              {jpegs[candidate.id] ? 'JPEG in cache' : 'JPEG untested'}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.previewArea} onLayout={(event) => setAvailable(event.nativeEvent.layout)}>
        <View
          style={[
            styles.preview,
            {
              width: Math.min(available.width, available.height * aspectRatio),
              height: Math.min(available.height, available.width / aspectRatio),
            },
          ]}
          onLayout={(event) => setViewport(event.nativeEvent.layout)}
        >
          {id ? (
            <Camera2Preview
              ref={preview}
              cameraId={id}
              active={active}
              style={StyleSheet.absoluteFill}
              onAspectRatio={(event) => {
                if (event.nativeEvent.cameraId === id && event.nativeEvent.aspectRatio > 0)
                  setAspectRatio(event.nativeEvent.aspectRatio);
              }}
              onState={(event) => {
                if (
                  event.nativeEvent.cameraId === id &&
                  event.nativeEvent.state !== 'preview_started'
                )
                  setReady(false);
              }}
              onFirstFrame={(event) => {
                if (event.nativeEvent.cameraId === id && active) {
                  setReady(true);
                  setError(undefined);
                  setFrames((previous) => ({ ...previous, [id]: true }));
                }
              }}
              onError={(event) => {
                if (event.nativeEvent.cameraId === id) {
                  setReady(false);
                  setError(event.nativeEvent.message);
                }
              }}
            />
          ) : null}
          {reference ? (
            <GhostOverlay
              source={{ uri: reference.uri }}
              opacity={opacity}
              transform={transform}
              locked={locked}
              mirrored={mirrored}
              resetKey={resetKey}
            />
          ) : null}
          <GridOverlay />
          {error ? (
            <Pressable
              style={styles.error}
              accessibilityRole="button"
              onPress={id ? retry : () => void scan()}
            >
              <Text style={styles.text}>
                {error}
                {id ? '\nTap to retry selected ID' : ''}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <RecipeStrip
        selected={recipe}
        onSelect={setRecipe}
        disabled={busy}
        nativePreview
        direct={!reference}
        onUseNativePreview={() => {}}
      />
      <CameraControls
        hasReference={!!reference}
        opacity={opacity}
        flash="off"
        flashAvailable={false}
        flipAvailable={false}
        locked={locked}
        mirrored={mirrored}
        isCapturing={busy}
        isReady={ready && active}
        onCycleFlash={() => {}}
        onToggleLock={() => setLocked(!locked)}
        onToggleMirror={() => setMirrored(!mirrored)}
        onResetOverlay={() => setResetKey(resetKey + 1)}
        onFlipCamera={() => {}}
        onShutter={() => void capture()}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    padding: spacing.sm,
  },
  candidates: { flexGrow: 0, maxHeight: 85 },
  candidate: { padding: spacing.xs, borderWidth: 1, borderColor: colors.border },
  selected: { borderColor: colors.accent },
  text: { color: colors.textPrimary },
  note: { color: colors.textSecondary, paddingHorizontal: spacing.xs },
  previewArea: {
    flex: 1,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  preview: { backgroundColor: colors.black, overflow: 'hidden' },
  error: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    backgroundColor: colors.hud,
    padding: spacing.sm,
  },
});
