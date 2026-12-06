import type { ImageSourcePropType } from 'react-native';

export type SampleId =
  'standing-contrapposto' | 'walking-stride' | 'arms-raised' | 'half-body-portrait';

export interface SamplePose {
  readonly id: SampleId;
  readonly label: string;
  readonly aspectRatio: number;
  readonly source: ImageSourcePropType;
}

export const SAMPLE_WIDTH = 1080;
export const SAMPLE_HEIGHT = 1440;
const SAMPLE_ASPECT_RATIO = SAMPLE_WIDTH / SAMPLE_HEIGHT;

// Bundled reference studies. Maintain the PNGs separately from generated icons.
export const SAMPLE_POSES: readonly SamplePose[] = [
  {
    id: 'standing-contrapposto',
    label: 'Weight shift',
    aspectRatio: SAMPLE_ASPECT_RATIO,
    source: require('../../assets/samples/standing-contrapposto.png'),
  },
  {
    id: 'walking-stride',
    label: 'Mid-stride',
    aspectRatio: SAMPLE_ASPECT_RATIO,
    source: require('../../assets/samples/walking-stride.png'),
  },
  {
    id: 'arms-raised',
    label: 'Overhead reach',
    aspectRatio: SAMPLE_ASPECT_RATIO,
    source: require('../../assets/samples/arms-raised.png'),
  },
  {
    id: 'half-body-portrait',
    label: 'Hand to collar',
    aspectRatio: SAMPLE_ASPECT_RATIO,
    source: require('../../assets/samples/half-body-portrait.png'),
  },
];

export function findSamplePose(id: SampleId): SamplePose {
  const sample = SAMPLE_POSES.find((pose) => pose.id === id);

  if (!sample) {
    throw new Error(`Unknown sample pose: ${id}`);
  }

  return sample;
}
