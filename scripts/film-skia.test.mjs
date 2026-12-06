import assert from 'node:assert/strict';
import test from 'node:test';
import CanvasKitInit from 'canvaskit-wasm/full';

import { FILM_SKSL, makeFilmAtlas } from '../src/film/filmShader.ts';
import { FILM_RECIPES, getRecipeCube, RECIPES, renderFilmPixel } from '../src/film/recipes.ts';

const kit = await CanvasKitInit();
const info = (width, height) => ({
  width,
  height,
  alphaType: kit.AlphaType.Opaque,
  colorType: kit.ColorType.RGBA_8888,
  colorSpace: kit.ColorSpace.SRGB,
});

test('installed CanvasKit compiles SkSL and matches the CPU renderer on SDR pixels', () => {
  const effect = kit.RuntimeEffect.Make(FILM_SKSL);
  assert.ok(effect, 'film SkSL compiled');
  const width = 5;
  const height = 3;
  const seed = 7;
  const samples = [
    [255, 0, 0],
    [64, 126, 210],
    [0, 0, 0],
    [255, 255, 255],
    [28, 19, 50],
  ];
  const colors = Array.from({ length: width * height }, (_, i) => [
    ...samples[(i + Math.floor(i / width)) % samples.length],
    255,
  ]).flat();
  const image = kit.MakeImage(info(width, height), new Uint8Array(colors), width * 4);
  const input = image.makeShaderOptions(
    kit.TileMode.Clamp,
    kit.TileMode.Clamp,
    kit.FilterMode.Nearest,
    kit.MipmapMode.None,
  );
  try {
    for (const recipe of FILM_RECIPES) {
      const { size, values } = getRecipeCube(recipe);
      const { grain, vignette } = RECIPES[recipe];
      const atlas = kit.MakeImage(
        { ...info(size, 3 * size * size), alphaType: kit.AlphaType.Premul },
        makeFilmAtlas(values),
        size * 4,
      );
      const lut = atlas.makeShaderOptions(
        kit.TileMode.Clamp,
        kit.TileMode.Clamp,
        kit.FilterMode.Linear,
        kit.MipmapMode.None,
      );
      const shader = effect.makeShaderWithChildren(
        [width, height, size, seed, grain, vignette, 0],
        [input, lut],
      );
      const paint = new kit.Paint();
      const surface = kit.MakeSurface(width, height);
      try {
        paint.setShader(shader);
        const canvas = surface.getCanvas();
        canvas.drawRect(kit.XYWHRect(0, 0, width, height), paint);
        const rgba = canvas.readPixels(0, 0, info(width, height));
        assert.ok(rgba instanceof Uint8Array);
        for (let i = 0; i < width * height; i++) {
          const rgb = colors.slice(i * 4, i * 4 + 3).map((value) => value / 255);
          const expected = renderFilmPixel(recipe, rgb, {
            x: i % width,
            y: Math.floor(i / width),
            width,
            height,
            seed,
          });
          expected.forEach((value, channel) => {
            assert.ok(
              Math.abs(rgba[i * 4 + channel] - 255 * value) <= 2,
              [recipe, i, channel, rgba[i * 4 + channel], 255 * value].join(' '),
            );
          });
        }
      } finally {
        surface.delete();
        paint.delete();
        shader.delete();
        lut.delete();
        atlas.delete();
      }
    }
  } finally {
    input.delete();
    image.delete();
    effect.delete();
  }
});

test('tagged Display P3 input is converted to SDR sRGB before grading', () => {
  const { size, values } = getRecipeCube('gold');
  const effect = kit.RuntimeEffect.Make(FILM_SKSL);
  assert.ok(effect);
  const p3 = { ...info(1, 1), colorSpace: kit.ColorSpace.DISPLAY_P3 };
  const source = kit.MakeImage(p3, Uint8Array.of(145, 95, 75, 255), 4);
  const srgb = source.readPixels(0, 0, info(1, 1));
  assert.ok(srgb instanceof Uint8Array);
  assert.notDeepEqual([...srgb.slice(0, 3)], [145, 95, 75]);
  const atlas = kit.MakeImage(
    { ...info(size, 3 * size * size), alphaType: kit.AlphaType.Premul },
    makeFilmAtlas(values),
    size * 4,
  );
  const input = source.makeShaderOptions(
    kit.TileMode.Clamp,
    kit.TileMode.Clamp,
    kit.FilterMode.Nearest,
    kit.MipmapMode.None,
  );
  const lut = atlas.makeShaderOptions(
    kit.TileMode.Clamp,
    kit.TileMode.Clamp,
    kit.FilterMode.Linear,
    kit.MipmapMode.None,
  );
  const { grain, vignette } = RECIPES.gold;
  const shader = effect.makeShaderWithChildren([1, 1, size, 7, grain, vignette, 1], [input, lut]);
  const paint = new kit.Paint();
  const output = kit.Malloc(Uint8Array, 4);
  const surface = kit.MakeRasterDirectSurface(p3, output, 4);
  assert.ok(surface);
  try {
    paint.setShader(shader);
    surface.getCanvas().drawRect(kit.XYWHRect(0, 0, 1, 1), paint);
    surface.flush();
    const actual = output.toTypedArray();
    const expected = renderFilmPixel(
      'gold',
      [...srgb.slice(0, 3)].map((value) => value / 255),
      { x: 0, y: 0, width: 1, height: 1, seed: 7 },
    );
    expected.forEach((value, channel) => assert.ok(Math.abs(actual[channel] - 255 * value) <= 2));
  } finally {
    surface.delete();
    kit.Free(output);
    paint.delete();
    shader.delete();
    lut.delete();
    input.delete();
    atlas.delete();
    source.delete();
    effect.delete();
  }
});

function withOrientation(jpeg, orientation) {
  const exif = Uint8Array.from([
    0xff,
    0xe1,
    0,
    34,
    69,
    120,
    105,
    102,
    0,
    0,
    73,
    73,
    42,
    0,
    8,
    0,
    0,
    0,
    1,
    0,
    0x12,
    1,
    3,
    0,
    1,
    0,
    0,
    0,
    orientation,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
  ]);
  const tagged = new Uint8Array(jpeg.length + exif.length);
  tagged.set(jpeg.subarray(0, 2));
  tagged.set(exif, 2);
  tagged.set(jpeg.subarray(2), 2 + exif.length);
  return tagged;
}

test('CanvasKit decodes all eight EXIF orientations of an asymmetric JPEG', () => {
  const width = 24;
  const height = 16;
  const colors = [
    [230, 20, 20],
    [20, 215, 20],
    [20, 20, 215],
    [220, 210, 20],
    [210, 20, 220],
    [20, 210, 220],
  ];
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      rgba.set([...colors[Math.floor(y / 8) * 3 + Math.floor(x / 8)], 255], (y * width + x) * 4);
    }
  }
  const source = kit.MakeImage(info(width, height), rgba, width * 4);
  const jpeg = source.encodeToBytes(kit.ImageFormat.JPEG, 100);
  source.delete();
  assert.ok(jpeg?.length);
  const order = [
    [0, 1, 2, 3, 4, 5],
    [2, 1, 0, 5, 4, 3],
    [5, 4, 3, 2, 1, 0],
    [3, 4, 5, 0, 1, 2],
    [0, 3, 1, 4, 2, 5],
    [3, 0, 4, 1, 5, 2],
    [5, 2, 4, 1, 3, 0],
    [2, 5, 1, 4, 0, 3],
  ];

  for (const [index, expected] of order.entries()) {
    const image = kit.MakeImageFromEncoded(withOrientation(jpeg, index + 1));
    assert.ok(image);
    try {
      const rotated = index >= 4;
      assert.equal(image.width(), rotated ? height : width);
      assert.equal(image.height(), rotated ? width : height);
      const columns = image.width() / 8;
      expected.forEach((colorIndex, position) => {
        const x = (position % columns) * 8 + 4;
        const y = Math.floor(position / columns) * 8 + 4;
        const pixel = image.readPixels(x, y, info(1, 1));
        assert.ok(pixel instanceof Uint8Array);
        colors[colorIndex].forEach((value, channel) =>
          assert.ok(Math.abs(pixel[channel] - value) < 25, 'orientation ' + (index + 1)),
        );
      });
    } finally {
      image.delete();
    }
  }
});
