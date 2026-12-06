import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';
import { ArrowUpRight, Camera, Check, ImageSquare } from 'phosphor-react-native';
import { useCallback, useEffect, useState } from 'react';
import { requireOptionalNativeModule } from 'expo-modules-core';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  PlatformColor,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  SAMPLE_HEIGHT,
  SAMPLE_POSES,
  SAMPLE_WIDTH,
  type SampleId,
  type SamplePose,
} from '@/assets/samples';
import { colors, spacing, typography } from '@/theme';
import type { ReferenceImage } from '@/types/media';
import type { RootStackParamList } from '@/types/navigation';

const backendModule =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<{
        camera2ExperimentAvailableAsync(): Promise<boolean>;
        cameraBackendAsync(requested: string): Promise<string>;
      }>('RawPoseCameraDiagnostics')
    : null;

type ImportScreenProps = NativeStackScreenProps<RootStackParamList, 'Import'>;

// Android 12+ provides tonal resources through React Native's PlatformColor.
const hasDynamicColor = Platform.OS === 'android' && Number(Platform.Version) >= 31;
const libraryAccent = hasDynamicColor
  ? PlatformColor('@android:color/system_accent1_200')
  : colors.libraryAccent;
const libraryInk = hasDynamicColor
  ? PlatformColor('@android:color/system_accent1_900')
  : colors.ink;

export function ImportScreen({ navigation }: ImportScreenProps) {
  const [selectedPose, setSelectedPose] = useState<SampleId | null>(null);
  const [isPicking, setIsPicking] = useState(false);
  const [available, setAvailable] = useState(false);
  const [mode, setMode] = useState<'vision' | 'camera2'>('vision');
  const [claimed, setClaimed] = useState(false);
  const [claiming, setClaiming] = useState(false);
  useEffect(() => {
    if (!backendModule) return;
    void Promise.all([
      backendModule.camera2ExperimentAvailableAsync(),
      backendModule.cameraBackendAsync(''),
    ])
      .then(([enabled, current]) => {
        setAvailable(enabled);
        if (current === 'vision' || current === 'camera2') {
          setMode(current);
          setClaimed(true);
        }
      })
      .catch(() => {});
  }, []);
  const enter = useCallback(
    async (reference?: ReferenceImage) => {
      if (claiming) return;
      setClaiming(true);
      try {
        const actual = backendModule ? await backendModule.cameraBackendAsync(mode) : 'vision';
        if (actual !== mode)
          throw new Error(
            'The camera backend is already selected for this process. Restart the app to change it.',
          );
        setClaimed(true);
        if (actual === 'camera2') navigation.navigate('Camera2', { reference });
        else navigation.navigate('Camera', { reference });
      } catch (cause) {
        Alert.alert(
          'Camera unavailable',
          cause instanceof Error ? cause.message : 'Could not select camera backend.',
        );
      } finally {
        setClaiming(false);
      }
    },
    [claiming, mode, navigation],
  );

  const goToCamera = useCallback(
    (reference: ReferenceImage) => {
      void enter(reference);
    },
    [enter],
  );

  const pickFromLibrary = useCallback(async () => {
    setIsPicking(true);

    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        exif: false,
        allowsMultipleSelection: false,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      if (!asset) {
        throw new Error('The picker returned no image.');
      }

      setSelectedPose(null);
      goToCamera({
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
        source: 'library',
        label: asset.fileName ?? 'Library reference',
      });
    } catch (cause) {
      Alert.alert(
        'Could not open that photo',
        cause instanceof Error ? cause.message : 'Try picking a different image.',
      );
    } finally {
      setIsPicking(false);
    }
  }, [goToCamera]);

  const openSample = useCallback(
    (sample: SamplePose) => {
      const resolved = Image.resolveAssetSource(sample.source);

      if (!resolved) {
        throw new Error(`The ${sample.label} sample asset could not be resolved.`);
      }

      setSelectedPose(sample.id);
      goToCamera({
        uri: resolved.uri,
        width: resolved.width || SAMPLE_WIDTH,
        height: resolved.height || SAMPLE_HEIGHT,
        source: 'sample',
        label: sample.label,
      });
    },
    [goToCamera],
  );

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="light" hidden={false} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.wordmark}>
          RawPose
        </Text>
        <Pressable
          accessibilityRole="button"
          disabled={isPicking}
          onPress={() => void enter()}
          style={({ pressed }) => [styles.directCamera, pressed && styles.pressed]}
        >
          <Camera size={26} weight="regular" color={colors.ink} />
          <Text style={styles.directLabel}>Open camera</Text>
          <ArrowUpRight size={20} color={colors.ink} />
        </Pressable>

        {available ? (
          <Pressable
            accessibilityRole="button"
            disabled={claimed || claiming}
            onPress={() => setMode(mode === 'vision' ? 'camera2' : 'vision')}
            style={styles.import}
          >
            <Text style={styles.importLabel}>
              Camera mode: {mode === 'camera2' ? 'Camera2 experimental' : 'Normal'}
              {claimed ? ' (restart app to change)' : ' · tap to change'}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: isPicking, disabled: isPicking }}
          onPress={pickFromLibrary}
          disabled={isPicking}
          style={({ pressed }) => [styles.import, pressed && styles.pressed]}
        >
          {isPicking ? (
            <ActivityIndicator size="small" color={colors.textSecondary} />
          ) : (
            <ImageSquare size={20} color={colors.textSecondary} />
          )}
          <Text style={styles.importLabel}>
            {isPicking ? 'Opening library…' : 'Import reference'}
          </Text>
        </Pressable>

        <Text accessibilityRole="header" style={styles.section}>
          Pose studies
        </Text>
        <View style={styles.sheet}>
          {SAMPLE_POSES.map((sample) => {
            const selected = selectedPose === sample.id;
            return (
              <Pressable
                key={sample.id}
                accessibilityRole="button"
                accessibilityLabel={`Use ${sample.label}`}
                accessibilityState={{ selected, disabled: isPicking }}
                android_ripple={{ color: colors.libraryRipple, foreground: true }}
                onPress={() => openSample(sample)}
                disabled={isPicking}
                style={({ pressed }) => [
                  styles.sample,
                  selected && styles.sampleSelected,
                  pressed && styles.samplePressed,
                ]}
              >
                <View style={[styles.mount, { aspectRatio: sample.aspectRatio }]}>
                  <Image
                    source={sample.source}
                    style={styles.photo}
                    resizeMode="contain"
                    accessible={false}
                  />
                </View>
                <View style={styles.sampleFooter}>
                  <Text style={styles.caption}>{sample.label}</Text>
                  {selected ? <Check size={16} weight="bold" color={colors.libraryAccent} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  wordmark: { ...typography.libraryTitle, color: colors.textPrimary, marginBottom: spacing.lg },
  directCamera: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: libraryAccent,
    borderRadius: 12,
  },
  directLabel: { ...typography.sectionTitle, flex: 1, color: libraryInk },
  pressed: { opacity: 0.8 },
  import: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    marginTop: spacing.xs,
  },
  importLabel: { ...typography.label, flex: 1, color: colors.textPrimary },
  section: {
    ...typography.sectionTitle,
    color: colors.textPrimary,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  sheet: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.xs,
  },
  sample: {
    width: '49%',
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.xxs,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.surface,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  sampleSelected: { borderColor: libraryAccent },
  samplePressed: { backgroundColor: colors.surfaceElevated },
  mount: {
    width: 48,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 5,
    overflow: 'hidden',
  },
  photo: { width: '100%', height: '100%' },
  sampleFooter: { flex: 1, gap: spacing.xxs, paddingRight: spacing.xxs },
  caption: { ...typography.caption, color: colors.textPrimary },
});
