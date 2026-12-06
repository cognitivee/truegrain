export type RGB = readonly [number, number, number];
export interface Cube {
  readonly size: number;
  readonly min: RGB;
  readonly max: RGB;
  readonly values: Float32Array;
}

function triple(tokens: string[], float32 = false): RGB {
  const [r, g, b] = tokens.map(Number);
  const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  if (
    tokens.length !== 3 ||
    tokens.some((token) => !decimal.test(token)) ||
    r === undefined ||
    g === undefined ||
    b === undefined ||
    ![r, g, b].every((value) => Number.isFinite(float32 ? Math.fround(value) : value))
  ) {
    throw new Error('Expected three finite decimal values.');
  }
  return [r, g, b];
}

// The supported .cube subset stores red fastest, followed by green and blue.
export function parseCube(source: string): Cube {
  let size = 0;
  let min: RGB = [0, 0, 0];
  let max: RGB = [1, 1, 1];
  let values: Float32Array | undefined;
  let offset = 0;
  const headers = new Set<string>();
  // Scan one row at a time so a full lattice does not need a second array of lines.
  for (const [raw] of source.matchAll(/[^\r\n]+/g)) {
    const [key, ...tokens] = raw.split('#')[0]?.trim().split(/\s+/) ?? [];
    if (!key) continue;
    if (['TITLE', 'LUT_3D_SIZE', 'DOMAIN_MIN', 'DOMAIN_MAX'].includes(key)) {
      if (offset || headers.has(key)) throw new Error('Duplicate or misplaced cube header.');
      headers.add(key);
      switch (key) {
        case 'TITLE':
          if (!/^\s*TITLE\s+"[^"]*"\s*(?:#.*)?$/.test(raw)) throw new Error('Invalid cube title.');
          break;
        case 'LUT_3D_SIZE':
          size = Number(tokens[0]);
          if (tokens.length !== 1 || !/^\d+$/.test(tokens[0] ?? '') || size < 2 || size > 65) {
            throw new Error('Cube size must be an integer from 2 to 65.');
          }
          values = new Float32Array(size ** 3 * 3);
          break;
        case 'DOMAIN_MIN':
          min = triple(tokens);
          break;
        case 'DOMAIN_MAX':
          max = triple(tokens);
          break;
      }
    } else {
      if (!values || offset >= values.length) throw new Error('Unexpected cube row.');
      values.set(triple([key, ...tokens], true), offset);
      offset += 3;
    }
  }
  if (!values || offset !== values.length) throw new Error('Missing cube rows.');
  const spans = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  if (spans.some((span) => !Number.isFinite(span) || span <= 0)) {
    throw new Error('Cube domain must have a finite positive span on each channel.');
  }
  return { size, min, max, values };
}

const mix = (a: number, b: number, weight: number) => a + (b - a) * weight;

export function sampleCube({ size, min, max, values }: Cube, [r, g, b]: RGB): RGB {
  if (![r, g, b].every(Number.isFinite)) throw new Error('Expected finite RGB input.');
  const coordinate = (n: number, low: number, high: number) =>
    ((Math.min(high, Math.max(low, n)) - low) / (high - low)) * (size - 1);
  const x = coordinate(r, min[0], max[0]);
  const y = coordinate(g, min[1], max[1]);
  const z = coordinate(b, min[2], max[2]);
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const base = 3 * (ix + size * (iy + size * iz));
  const dx = ix < size - 1 ? 3 : 0;
  const dy = iy < size - 1 ? size * 3 : 0;
  const dz = iz < size - 1 ? size * size * 3 : 0;
  const channel = (c: number) => {
    const at = (offset: number) => values[base + c + offset] ?? 0;
    const plane = (depth: number) =>
      mix(
        mix(at(depth), at(depth + dx), x - ix),
        mix(at(depth + dy), at(depth + dy + dx), x - ix),
        y - iy,
      );
    return mix(plane(0), plane(dz), z - iz);
  };
  return [channel(0), channel(1), channel(2)];
}
