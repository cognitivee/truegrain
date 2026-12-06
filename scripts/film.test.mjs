import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { parseCube, sampleCube } from '../src/film/cube.ts';
import { FILM_RECIPES, generateCube, renderFilmPixel, sampleRecipe } from '../src/film/recipes.ts';
import { projectReference } from '../src/utils/comparisonGeometry.ts';

const identity = 'LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n';
const pixel = { x: 50, y: 50, width: 101, height: 101, seed: 7 };

test('Original returns the original sample without clamping or spatial effects', () => {
  const rgb = [-0.125, 0.5, 1.125];
  assert.strictEqual(sampleRecipe('original', rgb), rgb);
  assert.strictEqual(renderFilmPixel('original', rgb, pixel), rgb);
});

test('identity preserves samples and red is the fastest axis', () => {
  const cube = parseCube('TITLE "Identity #1"\r\n' + identity.replaceAll('\n', '\r\n'));
  for (const rgb of [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [0.125, 0.5, 0.75],
  ]) {
    assert.deepEqual(sampleCube(cube, rgb), rgb);
  }
});

test('ranges are independent per channel and clamp at their boundaries', () => {
  const cube = parseCube('DOMAIN_MIN -1 2 0\nDOMAIN_MAX 1 6 0.5\n' + identity);
  assert.deepEqual(sampleCube(cube, [0, 3, 0.375]), [0.5, 0.25, 0.75]);
  assert.deepEqual(sampleCube(cube, [-5, 30, 0.5]), [0, 1, 1]);
  assert.throws(() => sampleCube(cube, [NaN, 0, 1]), /finite/);
});

test('very small decimal domains are normalized before Float32 lattice sampling', () => {
  const cube = parseCube('DOMAIN_MAX 2e-50 4e-50 8e-50\r' + identity);
  assert.deepEqual(sampleCube(cube, [1e-50, 1e-50, 6e-50]), [0.5, 0.25, 0.75]);
});

test('trilinear interpolation weights a single nonzero corner on all three axes', () => {
  const cube = parseCube('LUT_3D_SIZE 2\n' + '0 0 0\n'.repeat(7) + '1 0.5 0.25 # corner\n');
  assert.deepEqual(sampleCube(cube, [0.5, 0.25, 0.75]), [0.09375, 0.046875, 0.0234375]);
});

test('rejects malformed headers, domains, row counts and numeric input', () => {
  for (const invalid of [
    '',
    identity.trimEnd().slice(0, -6),
    identity + '0 0 0',
    'LUT_1D_SIZE 2\n' + identity,
    identity.replace('SIZE 2', 'SIZE 66'),
    identity.replace('SIZE 2', 'SIZE 2.0'),
    'DOMAIN_MIN 1 0 0\n' + identity,
    'DOMAIN_MAX 0 1 1\n' + identity,
    'DOMAIN_MIN -1e308 0 0\nDOMAIN_MAX 1e308 1 1\n' + identity,
    'TITLE unquoted\n' + identity,
    'LUT_3D_SIZE 2\n' + identity,
    identity + 'DOMAIN_MIN 0 0 0',
    ...['NaN', 'Infinity', '0xff', '1e39', '.'].map((value) =>
      identity.replace('0 0 0', value + ' 0 0'),
    ),
  ])
    assert.throws(() => parseCube(invalid));
});

test('shipped recipes match the generator and produce distinct colors', () => {
  const samples = FILM_RECIPES.map((recipe) => {
    const asset = readFileSync(
      new URL('../assets/film/' + recipe + '.cube', import.meta.url),
      'utf8',
    );
    assert.equal(asset, generateCube(recipe));
    const rgb = [0.32, 0.54, 0.72];
    assert.deepEqual(sampleRecipe(recipe, rgb), sampleCube(parseCube(asset), rgb));
    return sampleRecipe(recipe, rgb).join(',');
  });
  assert.equal(new Set(samples).size, 3);
});

test('grain is deterministic and seed-dependent, with radial darkening', () => {
  const rgb = [0.5, 0.5, 0.5];
  const center = renderFilmPixel('gold', rgb, pixel);
  assert.deepEqual(center, renderFilmPixel('gold', rgb, pixel));
  assert.notDeepEqual(center, renderFilmPixel('gold', rgb, { ...pixel, seed: 8 }));
  const corner = renderFilmPixel('gold', rgb, { ...pixel, x: 0, y: 0 });
  assert.ok(corner.every((channel, index) => channel < center[index]));
  assert.deepEqual(renderFilmPixel('gold', [0, 0, 0], pixel), [0, 0, 0]);
});

test('film output stays in the encoded SDR range across saturated samples', () => {
  for (const recipe of FILM_RECIPES) {
    for (const rgb of [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [1, 1, 1],
      [0.02, 0.02, 0.02],
    ]) {
      const graded = renderFilmPixel(recipe, rgb, { ...pixel, x: 0, y: 100 });
      assert.ok(graded.every((channel) => channel >= 0 && channel <= 1));
    }
  }
});

test('reference projection keeps the tall viewfinder centered within the still', () => {
  const transform = { translateX: 0.25, translateY: -0.25, scale: 1.2, rotation: 15 };
  assert.deepEqual(
    projectReference(transform, { width: 300, height: 600 }, { width: 450, height: 600 }),
    { width: 300, height: 600, left: 75, top: 0, translateX: 75, translateY: -150 },
  );
});
