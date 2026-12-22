import { useCallback, useEffect, useMemo } from 'react';
import { StyleSheet, type ImageSourcePropType, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { overlay as overlayTokens } from '@/theme';
import type { OverlayTransform } from '@/types/camera';
import { normalizeReferenceOffset, referenceOffsetToPixels } from '@/utils/comparisonGeometry';

const SPRING = { damping: 20, stiffness: 180, mass: 0.6 } as const;
const FLIP_DURATION = 180;

export interface GhostOverlayProps {
  source: ImageSourcePropType;
  /** Driven by the opacity slider; kept as a shared value to stay off the JS thread. */
  opacity: SharedValue<number>;
  transform: SharedValue<OverlayTransform>;
  locked: boolean;
  mirrored: boolean;
  /** Bump this number to animate the overlay back to its original placement. */
  resetKey: number;
  minScale?: number;
  maxScale?: number;
}

function clamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.min(Math.max(value, min), max);
}

/**
 * The reference photo, pinned over the live preview. Pan, pinch and rotation
 * run entirely on the UI thread; mirroring flips through a timed scaleX so the
 * image turns like a card instead of jumping.
 */
export function GhostOverlay({
  source,
  opacity,
  transform,
  locked,
  mirrored,
  resetKey,
  minScale = overlayTokens.minScale,
  maxScale = overlayTokens.maxScale,
}: GhostOverlayProps) {
  // Keep placement relative to the preview when its layout changes with controls or insets.
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const scale = useSharedValue(1);
  const rotation = useSharedValue(0);
  const mirror = useSharedValue(mirrored ? -1 : 1);
  const container = useSharedValue({ width: 0, height: 0 });

  const panOriginX = useSharedValue(0);
  const panOriginY = useSharedValue(0);
  const scaleOrigin = useSharedValue(1);
  const pinchOriginX = useSharedValue(0);
  const pinchOriginY = useSharedValue(0);
  const pinchStartX = useSharedValue(0);
  const pinchStartY = useSharedValue(0);
  const rotationOrigin = useSharedValue(0);

  useEffect(() => {
    mirror.value = withTiming(mirrored ? -1 : 1, { duration: FLIP_DURATION });
  }, [mirror, mirrored]);

  useAnimatedReaction(
    () => ({
      translateX: translateX.value,
      translateY: translateY.value,
      scale: scale.value,
      rotation: rotation.value,
    }),
    (next) => {
      transform.value = next;
    },
    [transform],
  );

  useEffect(() => {
    if (resetKey === 0) return;

    translateX.value = withSpring(0, SPRING);
    translateY.value = withSpring(0, SPRING);
    scale.value = withSpring(1, SPRING);
    rotation.value = withSpring(0, SPRING);
  }, [resetKey, rotation, scale, translateX, translateY]);

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      container.value = { width, height };
    },
    [container],
  );

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!locked)
        .averageTouches(true)
        .onStart(() => {
          panOriginX.value = translateX.value;
          panOriginY.value = translateY.value;
        })
        .onUpdate((event) => {
          translateX.value = panOriginX.value + normalizeReferenceOffset(event.translationX, container.value.width);
          translateY.value = panOriginY.value + normalizeReferenceOffset(event.translationY, container.value.height);
        }),
    [container, locked, panOriginX, panOriginY, translateX, translateY],
  );

  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .enabled(!locked)
        .onStart((event) => {
          scaleOrigin.value = scale.value;
          pinchStartX.value = translateX.value;
          pinchStartY.value = translateY.value;
          pinchOriginX.value = normalizeReferenceOffset(event.focalX, container.value.width) - 0.5;
          pinchOriginY.value = normalizeReferenceOffset(event.focalY, container.value.height) - 0.5;
        })
        .onUpdate((event) => {
          const nextScale = clamp(scaleOrigin.value * event.scale, minScale, maxScale);
          const factor = nextScale / scaleOrigin.value;

          // Keep the point between the fingers pinned while the image grows.
          translateX.value = pinchOriginX.value - (pinchOriginX.value - pinchStartX.value) * factor;
          translateY.value = pinchOriginY.value - (pinchOriginY.value - pinchStartY.value) * factor;
          scale.value = nextScale;
        }),
    [
      container,
      locked,
      maxScale,
      minScale,
      pinchOriginX,
      pinchOriginY,
      pinchStartX,
      pinchStartY,
      scale,
      scaleOrigin,
      translateX,
      translateY,
    ],
  );

  const rotate = useMemo(
    () =>
      Gesture.Rotation()
        .enabled(!locked)
        .onStart(() => {
          rotationOrigin.value = rotation.value;
        })
        .onUpdate((event) => {
          rotation.value = rotationOrigin.value + (event.rotation * 180) / Math.PI;
        }),
    [locked, rotation, rotationOrigin],
  );

  const gesture = useMemo(
    () => Gesture.Simultaneous(pan, pinch, rotate),
    [pan, pinch, rotate],
  );

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: referenceOffsetToPixels(translateX.value, container.value.width) },
      { translateY: referenceOffsetToPixels(translateY.value, container.value.height) },
      { rotate: `${rotation.value}deg` },
      { scale: scale.value },
      { scaleX: mirror.value },
    ],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={styles.frame}
        onLayout={handleLayout}
        pointerEvents={locked ? 'none' : 'auto'}
      >
        <Animated.Image
          source={source}
          resizeMode="contain"
          style={[StyleSheet.absoluteFill, animatedStyle]}
          accessible={false}
          importantForAccessibility="no"
        />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  frame: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
});
