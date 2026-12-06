import { ScrollView, Pressable, StyleSheet, Text, View } from 'react-native';

import { RECIPES, RECIPE_IDS, type RecipeId } from '@/film/recipes';
import { colors, spacing, typography } from '@/theme';

export function RecipeStrip({
  selected,
  onSelect,
  disabled,
  nativePreview,
  onUseNativePreview,
  direct,
  cameraLabel,
}: {
  selected: RecipeId;
  onSelect: (recipe: RecipeId) => void;
  disabled: boolean;
  nativePreview: boolean;
  onUseNativePreview: () => void;
  direct: boolean;
  cameraLabel?: string;
}) {
  return (
    <View style={styles.strip}>
      {selected !== 'original' ? (
        <View style={styles.heading}>
          {nativePreview ? (
            <Text style={styles.note} accessibilityLiveRegion="polite">
              Native preview · recipe applied after capture
            </Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              disabled={disabled}
              onPress={onUseNativePreview}
              style={styles.previewAction}
            >
              <Text style={styles.note}>Use native preview</Text>
            </Pressable>
          )}
        </View>
      ) : null}
      <ScrollView horizontal contentContainerStyle={styles.options}>
        {direct && cameraLabel ? <Text style={styles.cameraLabel}>{cameraLabel}</Text> : null}
        {RECIPE_IDS.map((recipe) => (
          <Pressable
            key={recipe}
            accessibilityRole="radio"
            accessibilityState={{ checked: recipe === selected, disabled }}
            disabled={disabled}
            onPress={() => onSelect(recipe)}
            style={[
              styles.option,
              recipe === selected && styles.selected,
              direct && recipe === selected && styles.directSelected,
            ]}
          >
            <Text style={[styles.label, recipe === selected && styles.selectedLabel]}>
              {RECIPES[recipe].label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { backgroundColor: colors.hud, paddingTop: spacing.xs },
  heading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  note: { ...typography.caption, color: colors.textSecondary },
  previewAction: { minHeight: 44, justifyContent: 'center' },
  options: { paddingHorizontal: spacing.xs, gap: spacing.xxs },
  option: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 2,
    borderColor: colors.hud,
  },
  selected: { borderColor: colors.textPrimary },
  directSelected: { backgroundColor: colors.hudSelected, borderColor: colors.accent },
  cameraLabel: {
    ...typography.caption,
    color: colors.textMuted,
    alignSelf: 'center',
    paddingHorizontal: spacing.sm,
  },
  label: { ...typography.caption, color: colors.textSecondary },
  selectedLabel: { color: colors.textPrimary },
});
