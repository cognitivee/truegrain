export type SceneTest = 'off' | 'sdr' | 'scene';

export function resolveSceneTest(
  requested: SceneTest,
  enabled: boolean,
  supported: boolean,
): SceneTest {
  return enabled && supported ? requested : 'off';
}
