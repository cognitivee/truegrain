import { Camera, CaretLeft, GridNine } from 'phosphor-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IconButton } from '@/components/IconButton';
import { colors, control, spacing, typography } from '@/theme';

interface TopToolbarProps {
  onBack: () => void;
  gridEnabled: boolean;
  onToggleGrid: () => void;
  hdrEnabled: boolean;
  hdrRequested: boolean;
  hdrPending: boolean;
  hdrSupported: boolean;
  hdrUnavailableReason?: string;
  onToggleHdr: () => void;
  onNativeCamera: () => void;
  nativeCameraBusy: boolean;
}

export function TopToolbar({
  onBack,
  gridEnabled,
  onToggleGrid,
  hdrEnabled,
  hdrRequested,
  hdrPending,
  hdrSupported,
  hdrUnavailableReason,
  onToggleHdr,
  onNativeCamera,
  nativeCameraBusy,
}: TopToolbarProps) {
  const hdrActive = hdrEnabled && hdrSupported;
  let hdrStatus = 'Off';
  if (!hdrSupported) hdrStatus = hdrUnavailableReason ? 'Unverified' : 'N/A';
  else if (hdrPending) hdrStatus = 'Applying…';
  else if (hdrActive) hdrStatus = 'Reported';
  else if (hdrRequested) hdrStatus = 'Inactive';

  return (
    <View style={styles.container}>
      <IconButton Icon={CaretLeft} label="Close camera" onPress={onBack} />

      <View style={styles.group}>
        <Pressable
          onPress={onToggleHdr}
          disabled={!hdrSupported}
          accessibilityRole="switch"
          accessibilityLabel={
            !hdrSupported
              ? (hdrUnavailableReason ?? 'Hardware HDR is unavailable')
              : hdrPending
                ? 'Hardware HDR status pending'
                : hdrActive
                  ? 'Photo HDR session reported enabled; output is unverified'
                  : hdrRequested
                    ? 'Hardware HDR was requested but is not active'
                    : 'Hardware HDR is off'
          }
          accessibilityState={{
            checked: hdrActive,
            disabled: !hdrSupported,
            busy: hdrPending,
          }}
          style={({ pressed }) => [styles.hdr, pressed && styles.pressed]}
        >
          <Text
            style={[
              styles.hdrLabel,
              !hdrSupported && styles.unavailable,
              hdrActive && styles.active,
            ]}
          >
            HDR
          </Text>
          <Text style={[styles.hdrStatus, hdrPending && styles.active]}>{hdrStatus}</Text>
        </Pressable>

        <IconButton
          Icon={GridNine}
          label="Rule of thirds grid"
          onPress={onToggleGrid}
          active={gridEnabled}
        />

        <IconButton
          Icon={Camera}
          label="Use the native camera and keep the original photo"
          onPress={onNativeCamera}
          busy={nativeCameraBusy}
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
    minWidth: 108,
    flexDirection: 'row',
    gap: spacing.xxs,
    paddingHorizontal: spacing.xs,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  pressed: { backgroundColor: colors.surfaceElevated },
  hdrLabel: { ...typography.label, color: colors.textPrimary },
  hdrStatus: { ...typography.caption, color: colors.textMuted },
  unavailable: { color: colors.textMuted },
  active: { color: colors.accent },
});
