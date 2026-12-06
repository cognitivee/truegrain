import {
  AlphaType,
  ColorType,
  FilterMode,
  MipmapMode,
  Skia,
  TileMode,
  type SkCanvas,
  type SkImage,
  type SkRuntimeEffect,
} from '@shopify/react-native-skia';

import { FILM_SKSL, makeFilmAtlas } from './filmShader';
import { getRecipeCube, RECIPES, type FilmRecipeId } from './recipes';

export function createFilmEffect(): SkRuntimeEffect {
  const effect = Skia.RuntimeEffect.Make(FILM_SKSL);
  if (!effect) throw new Error('This device could not compile the film shader.');
  return effect;
}

export function getFilmTexture(recipe: FilmRecipeId) {
  const { size, values } = getRecipeCube(recipe);
  return { size, bytes: makeFilmAtlas(values), ...RECIPES[recipe] };
}

export function makeFilmImage(size: number, bytes: Uint8Array): SkImage {
  'worklet';
  const data = Skia.Data.fromBytes(bytes);
  try {
    const image = Skia.Image.MakeImage(
      {
        width: size,
        height: 3 * size * size,
        colorType: ColorType.RGBA_8888,
        alphaType: AlphaType.Premul,
      },
      data,
      size * 4,
    );
    if (!image) throw new Error('Could not create the film LUT texture.');
    return image;
  } finally {
    data.dispose();
  }
}

export function drawFilm(
  canvas: SkCanvas,
  source: SkImage,
  atlas: SkImage,
  effect: SkRuntimeEffect,
  settings: { size: number; seed: number; grain: number; vignette: number; convertSource: boolean },
) {
  'worklet';
  const width = source.width();
  const height = source.height();
  const input = source.makeShaderOptions(
    TileMode.Clamp,
    TileMode.Clamp,
    FilterMode.Nearest,
    MipmapMode.None,
  );
  try {
    const lattice = atlas.makeShaderOptions(
      TileMode.Clamp,
      TileMode.Clamp,
      FilterMode.Linear,
      MipmapMode.None,
    );
    try {
      const shader = effect.makeShaderWithChildren(
        [
          width,
          height,
          settings.size,
          settings.seed,
          settings.grain,
          settings.vignette,
          settings.convertSource ? 1 : 0,
        ],
        [input, lattice],
      );
      try {
        const paint = Skia.Paint();
        try {
          paint.setShader(shader);
          canvas.drawRect(Skia.XYWHRect(0, 0, width, height), paint);
        } finally {
          paint.dispose();
        }
      } finally {
        shader.dispose();
      }
    } finally {
      lattice.dispose();
    }
  } finally {
    input.dispose();
  }
}
