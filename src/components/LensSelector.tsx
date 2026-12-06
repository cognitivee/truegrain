import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { colors, spacing, typography } from '@/theme';

export function LensSelector({
  options,
  selectedId,
  disabled,
  onSelect,
}: {
  options: readonly { id: string; label: string }[];
  selectedId: string;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  if (options.length <= 1) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {options.map(({ id, label }) => {
        const checked = selectedId === id;
        return (
          <Pressable
            key={id}
            accessibilityRole="radio"
            accessibilityLabel={label + ' camera'}
            accessibilityState={{ checked, disabled }}
            disabled={disabled}
            onPress={() => onSelect(id)}
            style={[styles.lens, checked && styles.active]}
          >
            <Text style={[styles.label, checked && styles.activeLabel]}>{label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: spacing.xxs,
    paddingHorizontal: spacing.xs,
    backgroundColor: colors.hud,
  },
  lens: {
    minHeight: 44,
    minWidth: 56,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
  },
  active: { backgroundColor: colors.hudSelected, borderRadius: 6 },
  label: { ...typography.caption, color: colors.textSecondary },
  activeLabel: { color: colors.textPrimary },
});
