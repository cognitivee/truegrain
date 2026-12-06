// Red varies across each row, green down each slice and blue between slices.
// Each output channel has its own alpha plane, immune to color management.
export function makeFilmAtlas(values: Float32Array): Uint8Array {
  const samples = values.length / 3;
  const bytes = new Uint8Array(values.length * 4);
  for (let i = 0; i < samples; i++) {
    for (let channel = 0; channel < 3; channel++) {
      const value = values[i * 3 + channel] ?? 0;
      bytes[(samples * channel + i) * 4 + 3] = Math.round(Math.max(0, Math.min(1, value)) * 255);
    }
  }
  return bytes;
}

export const FILM_SKSL = `
uniform shader source;
uniform shader atlas;
uniform float2 dimensions;
uniform float size;
uniform float seed;
uniform float grainAmount;
uniform float vignetteAmount;
uniform float convertSource;

float3 linearize(float3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, float3(2.4)), step(0.04045, c));
}
float3 encode(float3 c) {
  return mix(c * 12.92, 1.055 * pow(c, float3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
float3 sampleLut(float2 p) {
  float2 plane = float2(0.0, size * size);
  return float3(atlas.eval(p).a, atlas.eval(p + plane).a, atlas.eval(p + 2.0 * plane).a);
}
half4 main(float2 p) {
  float3 encoded = float3(source.eval(p).rgb);
  if (convertSource > 0.5) {
    // Export samples in a tagged working color space. Return numeric sRGB
    // for raw readback; the working surface itself is never exported.
    encoded = encode(clamp(toLinearSrgb(encoded), 0.0, 1.0));
  }
  float3 rgb = clamp(encoded, 0.0, 1.0) * (size - 1.0);
  float blue = floor(rgb.b);
  float2 uv = rgb.rg + 0.5;
  float3 lo = sampleLut(uv + float2(0.0, blue * size));
  float3 hi = sampleLut(uv + float2(0.0, min(blue + 1.0, size - 1.0) * size));
  float3 light = linearize(mix(lo, hi, fract(rgb.b)));
  float luma = clamp(dot(light, float3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
  float radius = length(2.0 * p - dimensions) / length(dimensions);
  float edge = smoothstep(0.25, 1.0, radius);
  float2 pixel = floor(p);
  float hash = mod(pixel.x * 31.0 + pixel.y * 67.0 + seed * 29.0, 251.0);
  hash = mod(hash * hash * 17.0 + hash * 13.0 + 19.0, 251.0);
  float grain = (hash / 250.0 - 0.5) * grainAmount * sqrt(luma * (1.0 - luma));
  return half4(encode(clamp(light * (1.0 - vignetteAmount * edge) + grain, 0.0, 1.0)), 1.0);
}
`;
