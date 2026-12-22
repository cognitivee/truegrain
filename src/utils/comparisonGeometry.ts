import type { OverlayTransform } from '../types/camera';

interface Size {
  width: number;
  height: number;
}

export function projectReference(
  transform: OverlayTransform,
  viewport: Size,
  frame: Size,
) {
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
    translateX: transform.translateX * width,
    translateY: transform.translateY * height,
  };
}

export function snapshotReference(transform: OverlayTransform, mirrored: boolean, viewport?: Size) {
  return {
    referenceTransform: { ...transform },
    referenceMirrored: mirrored,
    referenceViewport: viewport && viewport.width > 0 && viewport.height > 0
      ? { ...viewport }
      : undefined,
  };
}
