import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, spacing, typography } from '@/theme';
import type {
  Camera2Candidate,
  Camera2Evidence,
  Camera2Resolution,
} from '@/utils/camera2Inventory';

type Controls = {
  zoom: number;
  exposure: number;
  torch: boolean;
  aeLocked: boolean;
  afLocked: boolean;
};

interface Props {
  visible: boolean;
  onClose: () => void;
  onScan: () => void;
  onRefreshPublic: () => void;
  scanning: boolean;
  ready: boolean;
  device?: Camera2Candidate;
  additional: Camera2Candidate[];
  onSelectInput: (input: Camera2Candidate) => void;
  statusFor: (id: string) => Camera2Evidence;
  controls: Controls;
  onControls: (controls: Partial<Controls>) => void;
  resolution?: Camera2Resolution;
  onResolution: (resolution?: Camera2Resolution) => void;
}

function Option({
  label,
  onPress,
  disabled,
  selected,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={styles.option}
    >
      <Text style={[styles.label, selected && styles.selected, disabled && styles.disabled]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Camera2Options({
  visible,
  onClose,
  onScan,
  onRefreshPublic,
  scanning,
  ready,
  device,
  additional,
  onSelectInput,
  statusFor,
  controls,
  onControls,
  resolution,
  onResolution,
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={styles.title}>
            Camera2 options
          </Text>
          <Option
            label={scanning ? 'Discovering cameras…' : 'Scan additional inputs'}
            onPress={onScan}
            disabled={scanning}
          />
          <Option label="Refresh public inventory" onPress={onRefreshPublic} disabled={scanning} />
          {additional.length > 0 ? (
            <>
              <Text accessibilityRole="header" style={styles.title}>
                Additional inputs
              </Text>
              {additional.map((input, index) => (
                <Option
                  key={input.id}
                  label={`${input.position === 'front' ? 'Front' : 'Rear'} input ${index + 1}${input.isVirtualDevice ? ' auto' : ''} · ${statusFor(input.id)}`}
                  selected={device?.id === input.id}
                  onPress={() => onSelectInput(input)}
                />
              ))}
            </>
          ) : null}
          {device?.torch && (
            <Option
              label={controls.torch ? 'Torch on' : 'Torch off'}
              selected={controls.torch}
              disabled={!ready}
              onPress={() => onControls({ torch: !controls.torch })}
            />
          )}
          {device?.aeLock && (
            <Option
              label={controls.aeLocked ? 'AE lock requested' : 'Lock AE'}
              selected={controls.aeLocked}
              disabled={!ready}
              onPress={() => onControls({ aeLocked: !controls.aeLocked })}
            />
          )}
          {device?.afLock && (
            <Option
              label={controls.afLocked ? 'AF lock requested' : 'Lock AF'}
              selected={controls.afLocked}
              disabled={!ready}
              onPress={() => onControls({ afLocked: !controls.afLocked })}
            />
          )}
          {device && device.exposureMax > device.exposureMin ? (
            <View style={styles.row}>
              <Option
                label="Decrease EV"
                disabled={!ready || controls.exposure <= device.exposureMin}
                onPress={() => onControls({ exposure: controls.exposure - 1 })}
              />
              <Text style={styles.label}>
                {(device.exposureStep * controls.exposure).toFixed(2)} EV
              </Text>
              <Option
                label="Increase EV"
                disabled={!ready || controls.exposure >= device.exposureMax}
                onPress={() => onControls({ exposure: controls.exposure + 1 })}
              />
            </View>
          ) : null}
          {device && device.resolutions.length > 0 ? (
            <>
              <Text accessibilityRole="header" style={styles.title}>
                JPEG resolution
              </Text>
              <Option
                label="Automatic resolution"
                selected={!resolution}
                onPress={() => onResolution()}
              />
              {device.resolutions.map((size) => (
                <Option
                  key={`${size.width}×${size.height}`}
                  label={`${size.width} × ${size.height}`}
                  selected={resolution?.width === size.width && resolution?.height === size.height}
                  onPress={() => onResolution(size)}
                />
              ))}
            </>
          ) : null}
          <Option label="Close options" onPress={onClose} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrimStrong,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheet: { maxHeight: '85%', flexGrow: 0, backgroundColor: colors.hud },
  content: { padding: spacing.md },
  title: { ...typography.label, color: colors.textPrimary, paddingVertical: spacing.xs },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  option: { minHeight: 48, justifyContent: 'center', padding: spacing.xs },
  label: { ...typography.label, color: colors.textSecondary },
  selected: { color: colors.textPrimary },
  disabled: { opacity: 0.5 },
});
