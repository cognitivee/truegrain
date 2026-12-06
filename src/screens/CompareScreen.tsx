import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ArrowCounterClockwise, Check, DownloadSimple, ShareNetwork } from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Alert, Image, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BeforeAfterSlider } from '@/components/BeforeAfterSlider';
import { ActionButton } from '@/components/ActionButton';
import { colors, spacing, typography } from '@/theme';
import type { RootStackParamList } from '@/types/navigation';

type CompareScreenProps = NativeStackScreenProps<RootStackParamList, 'Compare'>;

type SaveState = 'idle' | 'saving' | 'saved';

export function CompareScreen({ route, navigation }: CompareScreenProps) {
  const { reference, capture } = route.params;
  const [legendHeight, setLegendHeight] = useState(0);
  const [stage, setStage] = useState({ width: 0, height: 0 });

  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [isSharing, setIsSharing] = useState(false);

  const aspectRatio = capture.width > 0 && capture.height > 0 ? capture.width / capture.height : 0.75;
  const frameWidth = Math.min(stage.width, Math.max(0, stage.height - legendHeight) * aspectRatio);
  const frameHeight = frameWidth / aspectRatio;

  const measureStage = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setStage({ width, height });
  }, []);

  const saveToLibrary = useCallback(async () => {
    if (saveState !== 'idle') return;
    setSaveState('saving');

    try {
      const permission = await MediaLibrary.requestPermissionsAsync(true, ['photo']);

      if (!permission.granted) {
        setSaveState('idle');
        Alert.alert(
          'Permission needed',
          'Allow RawPose to add photos to your library, then try again.',
        );
        return;
      }

      await MediaLibrary.Asset.create(capture.uri);
      setSaveState('saved');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (cause) {
      setSaveState('idle');
      Alert.alert(
        'Could not save the photo',
        cause instanceof Error ? cause.message : 'The gallery rejected the file.',
      );
    }
  }, [capture.uri, saveState]);

  const shareCapture = useCallback(async () => {
    if (isSharing) return;
    setIsSharing(true);

    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Sharing unavailable', 'This phone cannot hand files to other apps.');
        return;
      }

      await Sharing.shareAsync(capture.uri, {
        mimeType: capture.mimeType,
        dialogTitle: 'Share your RawPose capture',
      });
    } catch (cause) {
      Alert.alert(
        'Could not share the photo',
        cause instanceof Error ? cause.message : 'The share sheet failed to open.',
      );
    } finally {
      setIsSharing(false);
    }
  }, [capture.mimeType, capture.uri, isSharing]);

  const saved = saveState === 'saved';

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="light" hidden={false} />
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>{reference ? 'Compare' : 'Photo'}</Text>
        <Text style={styles.dimensions}>{capture.width} × {capture.height}</Text>
      </View>

      <View style={styles.stage} onLayout={measureStage}>
        {reference ? (
          <View
            style={[styles.legend, { width: frameWidth || stage.width }]}
            onLayout={(event) => setLegendHeight(event.nativeEvent.layout.height)}
          >
            <Text style={styles.legendLabel}>Reference</Text>
            <Text style={styles.legendLabel}>Photo</Text>
          </View>
        ) : null}
        {frameWidth > 0 && reference ? (
          <BeforeAfterSlider
            referenceUri={reference.uri}
            captureUri={capture.uri}
            referenceTransform={capture.referenceTransform}
            referenceMirrored={capture.referenceMirrored}
            referenceViewport={capture.referenceViewport}
            width={frameWidth}
            height={frameHeight}
          />
        ) : null}
        {frameWidth > 0 && !reference ? (
          <Image
            accessibilityLabel="Captured photo"
            source={{ uri: capture.uri }}
            resizeMode="contain"
            style={{ width: frameWidth, height: frameHeight }}
          />
        ) : null}
      </View>

      <View style={styles.actions}>
        <ActionButton label="Retake" Icon={ArrowCounterClockwise} onPress={navigation.goBack} />
        <ActionButton
          label={saved ? 'Saved' : saveState === 'saving' ? 'Saving…' : 'Save photo'}
          Icon={saved ? Check : DownloadSimple}
          onPress={saveToLibrary}
          primary={!saved}
          disabled={saved}
          loading={saveState === 'saving'}
          style={styles.save}
        />
        <ActionButton
          label="Share"
          Icon={ShareNetwork}
          onPress={shareCapture}
          loading={isSharing}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  title: { ...typography.title, color: colors.textPrimary },
  dimensions: {
    ...typography.caption,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  legend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
  },
  legendLabel: { ...typography.caption, color: colors.textSecondary },
  stage: {
    flex: 1,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.sm,
  },
  save: { flex: 1 },
});
