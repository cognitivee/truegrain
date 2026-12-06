import type { OverlayTransform } from './camera';

/**
 * A bitmap the app can display, with dimensions in image pixels.
 * `uri` is a file:// URL or a bundled asset URI.
 */
export interface ImageAsset {
  readonly uri: string;
  readonly width: number;
  readonly height: number;
}

export type ReferenceSource = 'library' | 'sample' | 'native-camera';

/**
 * The picture the user wants to copy. It travels through the navigation stack
 * untouched so the compare screen can show the exact same reference later.
 */
export interface ReferenceImage extends ImageAsset {
  readonly source: ReferenceSource;
  readonly label: string;
}

/**
 * A capture produced by VisionCamera or by the native camera fallback.
 * `mirrored` records the file metadata when the camera reports it.
 */
export interface Capture extends ImageAsset {
  readonly capturedAt: number;
  readonly mirrored: boolean | null;
  readonly mimeType?: string;
}

/** A capture together with the reference placement used to compose the shot. */
export interface ComparisonCapture extends Capture {
  readonly referenceTransform: OverlayTransform;
  readonly referenceMirrored: boolean;
  readonly referenceViewport?: { width: number; height: number };
}
