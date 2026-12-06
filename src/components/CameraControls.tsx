import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  ArrowsLeftRight,
  Lightning,
  LightningSlash,
  Lock,
  LockOpen,
} from 'phosphor-react-native';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useReducedMotion, type SharedValue } from 'react-native-reanimated';

import { IconButton } from '@/components/IconButton';
import { OpacitySlider } from '@/components/OpacitySlider';
import { colors, control, overlay, spacing } from '@/theme';
import type { FlashMode } from '@/types/camera';

interface CameraControlsProps {
  opacity: SharedValue<number>;
  hasReference: boolean;
  flash: FlashMode;
  flashAvailable: boolean;
  flipAvailable: boolean;
  locked: boolean;
  mirrored: boolean;
  isCapturing: boolean;
  isReady: boolean;
  onCycleFlash: () => void;
  onToggleLock: () => void;
  onToggleMirror: () => void;
  onResetOverlay: () => void;
  onFlipCamera: () => void;
  onShutter: () => void;
}

export function CameraControls({
  opacity,
  hasReference,
  flash,
  flashAvailable,
  flipAvailable,
  locked,
  mirrored,
  isCapturing,
  isReady,
  onCycleFlash,
  onToggleLock,
  onToggleMirror,
  onResetOverlay,
  onFlipCamera,
  onShutter,
}: CameraControlsProps) {
  const reduceMotion = useReducedMotion();

  return (
    <View style={styles.deck}>
      {hasReference ? (
        <View style={styles.referenceTools}>
          <OpacitySlider opacity={opacity} min={overlay.minOpacity} max={overlay.maxOpacity} />
          <View style={styles.referenceActions}>
            <IconButton
              Icon={ArrowsLeftRight}
              label={mirrored ? 'Turn off reference mirroring' : 'Mirror reference'}
              caption={mirrored ? 'Mirrored' : 'Mirror'}
              onPress={onToggleMirror}
              active={mirrored}
            />
            <IconButton
              Icon={locked ? Lock : LockOpen}
              label={locked ? 'Unlock reference' : 'Lock reference to enable camera zoom'}
              caption={locked ? 'Locked' : 'Lock'}
              onPress={onToggleLock}
              active={locked}
            />
            <IconButton
              Icon={ArrowCounterClockwise}
              label="Reset reference position, size and rotation"
              caption="Reset"
              onPress={onResetOverlay}
            />
          </View>
        </View>
      ) : null}

      <View style={styles.shutterRow}>
        <View style={styles.side}>
          {flashAvailable ? (
            <IconButton
              Icon={flash === 'off' ? LightningSlash : Lightning}
              label={`Flash ${flash}`}
              caption={`Flash ${flash}`}
              onPress={onCycleFlash}
              active={flash !== 'off'}
            />
          ) : null}
        </View>
        <Pressable
          onPress={onShutter}
          disabled={isCapturing || !isReady}
          accessibilityRole="button"
          accessibilityLabel="Take photo"
          accessibilityState={{ disabled: isCapturing || !isReady, busy: isCapturing }}
          style={[styles.ring, !isReady && !isCapturing && styles.idle]}
        >
          {({ pressed }) => (
            <View
              style={[
                styles.core,
                pressed && styles.corePressed,
                pressed && !reduceMotion && styles.coreInset,
              ]}
            >
              {isCapturing ? <ActivityIndicator color={colors.ink} /> : null}
            </View>
          )}
        </Pressable>
        <View style={styles.side}>
          {flipAvailable ? (
            <IconButton
              Icon={ArrowsClockwise}
              label="Switch camera"
              caption="Flip camera"
              onPress={onFlipCamera}
              disabled={isCapturing}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  deck: { backgroundColor: colors.hud },
  referenceTools: {
    paddingHorizontal: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
  },
  referenceActions: { flexDirection: 'row', justifyContent: 'space-around' },
  shutterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  side: { flex: 1, alignItems: 'center' },
  ring: {
    width: control.shutterRing,
    height: control.shutterRing,
    borderRadius: control.shutterRing / 2,
    borderWidth: 1.5,
    borderColor: colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  idle: { opacity: 0.4 },
  corePressed: { backgroundColor: colors.textSecondary },
  coreInset: { transform: [{ scale: 0.92 }] },
  core: {
    width: control.shutter,
    height: control.shutter,
    borderRadius: control.shutter / 2,
    backgroundColor: colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
