import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';
import { ArrowUpRight, Check, ImageSquare } from 'phosphor-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, PlatformColor, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SAMPLE_POSES, type SampleId, type SamplePose } from '@/assets/samples';
import { colors, spacing, typography } from '@/theme';
import type { ReferenceImage } from '@/types/media';
import type { RootStackParamList } from '@/types/navigation';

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

  const goToCamera = useCallback(
    (reference: ReferenceImage) => {
      navigation.navigate('Camera', { reference });
    },
    [navigation],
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
        width: resolved.width ?? 1080,
        height: resolved.height ?? 1350,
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
        <Text accessibilityRole="header" style={styles.wordmark}>RawPose</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: isPicking, disabled: isPicking }}
          accessibilityLabel="Import a photo"
          android_ripple={{ color: colors.libraryRipple }}
          onPress={pickFromLibrary}
          disabled={isPicking}
          style={({ pressed }) => [styles.import, pressed && styles.importPressed]}
        >
          {isPicking
            ? <ActivityIndicator size="small" color={libraryInk} />
            : <ImageSquare size={22} color={colors.ink} />}
          <Text style={styles.importLabel}>{isPicking ? 'Opening library…' : 'Import a photo'}</Text>
          <ArrowUpRight size={19} color={colors.ink} />
        </Pressable>

        <Text accessibilityRole="header" style={styles.section}>Pose studies</Text>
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
                  <Image source={sample.source} style={styles.photo} resizeMode="contain" accessible={false} />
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
  import: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: libraryAccent,
    borderRadius: 30,
    overflow: 'hidden',
  },
  importLabel: { ...typography.label, flex: 1, color: libraryInk },
  importPressed: { borderRadius: 20, opacity: 0.85 },
  section: {
    ...typography.sectionTitle,
    color: colors.textPrimary,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  sheet: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.xs },
  sample: {
    width: '49%',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.surface,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  sampleSelected: { borderColor: libraryAccent },
  samplePressed: { borderRadius: 12, backgroundColor: colors.surfaceElevated },
  mount: { backgroundColor: colors.surfaceElevated, overflow: 'hidden' },
  photo: { width: '100%', height: '100%' },
  sampleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xxs,
    minHeight: 40,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  caption: { ...typography.caption, color: colors.textPrimary, flexShrink: 1 },
});
