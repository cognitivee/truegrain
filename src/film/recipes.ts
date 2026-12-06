import { parseCube, sampleCube, type Cube, type RGB } from './cube.ts';

export const RECIPES = {
  original: {
    label: 'Original',
    contrast: 0,
    saturation: 1,
    tint: [0, 0, 0],
    grain: 0,
    vignette: 0,
  },
  chrome: {
    label: 'Chrome',
    contrast: 0.22,
    saturation: 1.17,
    tint: [-0.018, 0.006, 0.028],
    grain: 0.018,
    vignette: 0.12,
  },
  portrait: {
    label: 'Portrait 400',
    contrast: -0.14,
    saturation: 0.91,
    tint: [0.029, 0.012, -0.014],
    grain: 0.026,
    vignette: 0.09,
  },
  gold: {
    label: 'Gold',
    contrast: 0.09,
    saturation: 1.07,
    tint: [0.056, 0.021, -0.04],
    grain: 0.022,
    vignette: 0.14,
  },
} as const;

export type RecipeId = keyof typeof RECIPES;
export type FilmRecipeId = Exclude<RecipeId, 'original'>;
export const FILM_RECIPES: readonly FilmRecipeId[] = ['chrome', 'portrait', 'gold'];
export const RECIPE_IDS: readonly RecipeId[] = ['original', ...FILM_RECIPES];
export const FILM_GRAIN_SEED = 7;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const linearize = (value: number) =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const encode = (value: number) =>
  value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
const luminance = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function grade(recipe: FilmRecipeId, rgb: RGB): RGB {
  const { contrast, saturation, tint } = RECIPES[recipe];
  const light = luminance(rgb);
  const channel = (value: number, bias: number) => {
    const saturated = clamp(light + (value - light) * saturation);
    const curved = saturated + contrast * saturated * (1 - saturated) * (2 * saturated - 1);
    return clamp(curved + bias * 4 * curved * (1 - curved));
  };
  return [channel(rgb[0], tint[0]), channel(rgb[1], tint[1]), channel(rgb[2], tint[2])];
}

// The lattice takes and returns normalized, transfer-encoded SDR sRGB.
export function generateCube(recipe: FilmRecipeId): string {
  const size = 17;
  const rows = [
    '# Truegrain original recipe. Input and output are encoded SDR sRGB.',
    'TITLE "' + RECIPES[recipe].label + '"',
    'LUT_3D_SIZE ' + size,
    'DOMAIN_MIN 0 0 0',
    'DOMAIN_MAX 1 1 1',
  ];
  for (let b = 0; b < size; b += 1) {
    for (let g = 0; g < size; g += 1) {
      for (let r = 0; r < size; r += 1) {
        rows.push(
          grade(recipe, [r / (size - 1), g / (size - 1), b / (size - 1)])
            .map((value) => value.toFixed(6))
            .join(' '),
        );
      }
    }
  }
  return rows.join('\n') + '\n';
}

const cubes = new Map<FilmRecipeId, Cube>();

export function getRecipeCube(recipe: FilmRecipeId): Cube {
  let cube = cubes.get(recipe);
  if (!cube) {
    cube = parseCube(generateCube(recipe));
    cubes.set(recipe, cube);
  }
  return cube;
}

export function sampleRecipe(recipe: RecipeId, rgb: RGB): RGB {
  return recipe === 'original' ? rgb : sampleCube(getRecipeCube(recipe), rgb);
}

export interface FilmPixel {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly seed: number;
}

// Use oriented image pixel indices and a stable seed per image.
export function renderFilmPixel(recipe: RecipeId, rgb: RGB, pixel: FilmPixel): RGB {
  if (recipe === 'original') return rgb;
  const { x, y, width, height, seed } = pixel;
  const graded = sampleRecipe(recipe, rgb);
  const linear: RGB = [linearize(graded[0]), linearize(graded[1]), linearize(graded[2])];
  const light = clamp(luminance(linear));
  const radius =
    Math.hypot(2 * (x + 0.5) - width, 2 * (y + 0.5) - height) / Math.hypot(width, height);
  const edge = clamp((radius - 0.25) / 0.75);
  const falloff = 1 - RECIPES[recipe].vignette * edge * edge * (3 - 2 * edge);
  const index = (x * 31 + y * 67 + seed * 29) % 251;
  const noise = (index * index * 17 + index * 13 + 19) % 251;
  const grain = (noise / 250 - 0.5) * RECIPES[recipe].grain * Math.sqrt(light * (1 - light));
  const channel = (value: number) => encode(clamp(value * falloff + grain));
  return [channel(linear[0]), channel(linear[1]), channel(linear[2])];
}
