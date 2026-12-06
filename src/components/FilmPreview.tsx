import { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { SkiaCamera, type SkiaCameraProps } from 'react-native-vision-camera-skia';
import { scheduleOnRN } from 'react-native-worklets';

import { FILM_GRAIN_SEED, type FilmRecipeId } from '@/film/recipes';
import { createFilmEffect, drawFilm, getFilmTexture, makeFilmImage } from '@/film/skiaFilm';

type Props = Omit<SkiaCameraProps, 'onFrame'> & {
  recipe: FilmRecipeId;
  onPreviewFailure: () => void;
};

export function FilmPreview({ recipe, onPreviewFailure, isActive, onError, ...camera }: Props) {
  const rendered = useSharedValue(false);
  const failed = useSharedValue(false);
  const film = useMemo(() => {
    // Keep these host objects alive with the worklet; they are released by
    // their native finalizers once both runtimes release the references.
    try {
      const { bytes, size, grain, vignette } = getFilmTexture(recipe);
      const effect = createFilmEffect();
      try {
        return {
          effect,
          atlas: makeFilmImage(size, bytes),
          settings: { size, grain, vignette, seed: FILM_GRAIN_SEED, convertSource: false },
        };
      } catch (error) {
        effect.dispose();
        throw error;
      }
    } catch {
      return null;
    }
  }, [recipe]);

  useEffect(() => {
    if (!isActive) return;
    if (!film) {
      onPreviewFailure();
      return;
    }
    const timer = setTimeout(() => {
      if (!rendered.get()) onPreviewFailure();
    }, 5000);
    return () => clearTimeout(timer);
  }, [film, isActive, onPreviewFailure, rendered]);

  if (!film) return null;

  return (
    <SkiaCamera
      {...camera}
      style={StyleSheet.absoluteFill}
      isActive={isActive}
      enablePreviewSizedOutputBuffers
      targetResolution={{ width: 960, height: 720 }}
      warnIfRenderSkipped={false}
      onError={(error) => {
        onError?.(error);
        onPreviewFailure();
      }}
      onFrame={(frame, render) => {
        'worklet';
        try {
          if (failed.get()) return;
          render(({ canvas, frameTexture }) => {
            try {
              drawFilm(canvas, frameTexture, film.atlas, film.effect, film.settings);
              if (!rendered.get()) rendered.set(true);
            } catch {
              failed.set(true);
              canvas.drawImage(frameTexture, 0, 0);
              scheduleOnRN(onPreviewFailure);
            }
          });
        } finally {
          frame.dispose();
        }
      }}
    />
  );
}
