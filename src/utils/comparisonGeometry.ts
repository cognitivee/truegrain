import type { OverlayTransform } from '../types/camera';

interface Size {
  width: number;
  height: number;
}

export function normalizeReferenceOffset(pixels: number, extent: number) {
  'worklet';
  return pixels / Math.max(extent, 1);
}

export function referenceOffsetToPixels(offset: number, extent: number) {
  'worklet';
  return offset * extent;
}

export function projectReference(transform: OverlayTransform, viewport: Size, frame: Size) {
  // The live camera center-covers the photo. Reverse that crop using one
  // scale for both axes, including the original reference's contain box.
  const fit = Math.min(frame.width / viewport.width, frame.height / viewport.height);
  const width = viewport.width * fit;
  const height = viewport.height * fit;
  return {
    width,
    height,
    left: (frame.width - width) / 2,
    top: (frame.height - height) / 2,
    translateX: referenceOffsetToPixels(transform.translateX, width),
    translateY: referenceOffsetToPixels(transform.translateY, height),
  };
}

export function snapshotReference(transform: OverlayTransform, mirrored: boolean, viewport?: Size) {
  return {
    referenceTransform: { ...transform },
    referenceMirrored: mirrored,
    referenceViewport:
      viewport && viewport.width > 0 && viewport.height > 0 ? { ...viewport } : undefined,
  };
}
