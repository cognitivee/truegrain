import type { FlashMode } from './camera';
import type { Capture } from './media';

/** Session-facing contract consumed by the shared camera screen. */
export interface PhotoEngine {
  isReady: boolean;
  isCapturing: boolean;
  error?: string;
  hdrSupported: boolean;
  sessionHdrEnabled: boolean | null;
  zoomBounds?: { min: number; max: number };
  readZoom(): number;
  setZoom(value: number): void;
  capture(flash: FlashMode): Promise<Capture | undefined>;
  suspend(): Promise<void>;
  retryCamera(): void;
}
