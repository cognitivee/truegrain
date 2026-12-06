import { AlphaType, ColorSpace, ColorType, Skia } from '@shopify/react-native-skia';
import { Images } from 'react-native-nitro-image';

import type { Capture } from '@/types/media';

import { FILM_GRAIN_SEED, type FilmRecipeId } from './recipes';
import { createFilmEffect, drawFilm, getFilmTexture, makeFilmImage } from './skiaFilm';

// RGBA decode, render and readback can each cost four bytes per pixel.
const MAX_PIXELS = 20_000_000;
const MAX_EDGE = 8192;

async function renderPixels(capture: Capture, recipe: FilmRecipeId) {
  const { width, height } = capture;
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    Math.max(width, height) > MAX_EDGE ||
    width * height > MAX_PIXELS
  ) {
    throw new Error('This photo exceeds the full-resolution film memory limit.');
  }
  if (!capture.uri.startsWith('file://') || capture.mimeType !== 'image/jpeg') {
    throw new Error('Film export requires a local SDR camera JPEG.');
  }

  const data = await Skia.Data.fromURI(capture.uri);
  try {
    const source = Skia.Image.MakeImageFromEncoded(data);
    if (!source) throw new Error('The camera JPEG could not be decoded.');
    try {
      // Skia decodes the encoded orientation, including EXIF mirroring. Validate
      // against the camera metadata before committing to the render dimensions.
      if (source.width() !== width || source.height() !== height) {
        throw new Error('The decoded photo geometry differs from camera metadata.');
      }

      const settings = getFilmTexture(recipe);
      const atlas = makeFilmImage(settings.size, settings.bytes);
      try {
        const effect = createFilmEffect();
        try {
          // In installed Skia 2.14 the native "srgb" path has a null
          // SkColorSpace. Use the tagged P3 path for source color management,
          // then convert in SkSL and read the numeric sRGB bytes unchanged.
          const surface = Skia.Surface.MakeOffscreen(width, height, {
            colorSpace: ColorSpace.DisplayP3,
          });
          if (!surface) throw new Error('A full-resolution Skia surface is unavailable.');
          try {
            drawFilm(surface.getCanvas(), source, atlas, effect, {
              ...settings,
              seed: FILM_GRAIN_SEED,
              convertSource: true,
            });
            surface.flush();
            const rendered = surface.makeImageSnapshot();
            try {
              const rgba = rendered.readPixels(0, 0, {
                width,
                height,
                alphaType: AlphaType.Premul,
                colorType: ColorType.RGBA_8888,
              });
              if (
                !(rgba instanceof Uint8Array) ||
                !(rgba.buffer instanceof ArrayBuffer) ||
                rgba.byteOffset !== 0 ||
                rgba.buffer.byteLength !== width * height * 4
              ) {
                throw new Error('Could not read the full-resolution film image.');
              }
              return rgba.buffer;
            } finally {
              rendered.dispose();
            }
          } finally {
            surface.dispose();
          }
        } finally {
          effect.dispose();
        }
      } finally {
        atlas.dispose();
      }
    } finally {
      source.dispose();
    }
  } finally {
    data.dispose();
  }
}

export async function exportFilm(capture: Capture, recipe: FilmRecipeId): Promise<Capture> {
  const buffer = await renderPixels(capture, recipe);
  const image = await Images.loadFromRawPixelDataAsync({
    buffer,
    width: capture.width,
    height: capture.height,
    pixelFormat: 'RGBA',
  });
  let path: string;
  try {
    if (image.width !== capture.width || image.height !== capture.height) {
      throw new Error('The JPEG encoder received unexpected image dimensions.');
    }
    path = await image.saveToTemporaryFileAsync('jpg', 95);
  } finally {
    image.dispose();
  }
  if (!path) throw new Error('The film JPEG could not be saved.');
  const uri = path.startsWith('file://') ? path : 'file://' + path;
  const encoded = await Skia.Data.fromURI(uri);
  try {
    const result = Skia.Image.MakeImageFromEncoded(encoded);
    if (!result) throw new Error('The saved film JPEG could not be opened.');
    try {
      if (result.width() !== capture.width || result.height() !== capture.height) {
        throw new Error('The saved film JPEG has unexpected dimensions.');
      }
    } finally {
      result.dispose();
    }
  } finally {
    encoded.dispose();
  }
  return { ...capture, uri };
}
