import { Camera, CaretLeft, GridNine } from 'phosphor-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IconButton } from '@/components/IconButton';
import { colors, control, spacing, typography } from '@/theme';
import type { photoHdrStatus } from '@/utils/photoHdr';

interface TopToolbarProps {
  onBack: () => void;
  gridEnabled: boolean;
  onToggleGrid: () => void;
  hdr: ReturnType<typeof photoHdrStatus>;
  hdrLocked: boolean;
  onToggleHdr: () => void;
  onNativeCamera: () => void;
  nativeCameraBusy: boolean;
  nativeCameraDisabled: boolean;
}

export function TopToolbar({
  onBack,
  gridEnabled,
  onToggleGrid,
  hdr,
  hdrLocked,
  onToggleHdr,
  onNativeCamera,
  nativeCameraBusy,
  nativeCameraDisabled,
}: TopToolbarProps) {
  const active = hdr.status === 'Configured';
  const pending = hdr.status === 'Applying…';

  return (
    <View style={styles.container}>
      <IconButton Icon={CaretLeft} label="Close camera" onPress={onBack} />

      <View style={styles.group}>
        {hdr.canToggle ? (
          <Pressable
            onPress={onToggleHdr}
            disabled={hdrLocked}
            accessibilityRole="switch"
            accessibilityLabel={`${hdr.label}, ${hdr.status}`}
            accessibilityState={{ checked: active, disabled: hdrLocked, busy: pending }}
            style={({ pressed }) => [styles.hdr, pressed && styles.pressed]}
          >
            <Text style={[styles.hdrLabel, active && styles.active]}>{hdr.label}</Text>
            <Text style={[styles.hdrStatus, pending && styles.active]}>{hdr.status}</Text>
          </Pressable>
        ) : (
          <View style={styles.hdr} accessible accessibilityLabel={`${hdr.label}, ${hdr.status}`}>
            <Text style={styles.hdrLabel}>{hdr.label}</Text>
            <Text style={styles.hdrStatus}>{hdr.status}</Text>
          </View>
        )}

        <IconButton
          Icon={GridNine}
          label="Rule of thirds grid"
          onPress={onToggleGrid}
          active={gridEnabled}
        />

        <IconButton
          Icon={Camera}
          label="Use the native camera"
          onPress={onNativeCamera}
          busy={nativeCameraBusy}
          disabled={nativeCameraDisabled}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xs,
  },
  group: { flexDirection: 'row', alignItems: 'center' },
  hdr: {
    minHeight: control.toolbarButton,
    minWidth: 100,
    maxWidth: 172,
    flexShrink: 1,
    gap: spacing.xxs,
    paddingHorizontal: spacing.xs,
    justifyContent: 'center',
  },
  pressed: { backgroundColor: colors.surfaceElevated },
  hdrLabel: { ...typography.label, color: colors.textPrimary },
  hdrStatus: { ...typography.caption, color: colors.textMuted },
  active: { color: colors.accent },
});
