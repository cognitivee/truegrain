import type { CameraFacing } from '../types/camera';

interface CameraInput {
  id: string;
  position: string;
  type: string;
  isVirtualDevice: boolean;
}

function isPhotoInput(device: CameraInput): boolean {
  return !['lidar-depth', 'time-of-flight-depth'].includes(device.type);
}

// Only top-level VisionCamera inputs can be bound by this session. Physical
// members of a logical input must never be added to this inventory.
export function getCameraLenses<T extends CameraInput>(
  devices: readonly T[],
  preferredRear?: T,
  preferredFront?: T,
) {
  const rear = devices.filter((device) => device.position === 'back' && isPhotoInput(device));
  const defaultRear =
    rear.find((device) => device.id === preferredRear?.id) ??
    rear.find((device) => device.isVirtualDevice) ??
    rear.find((device) => device.type === 'wide-angle') ??
    rear[0];

  const front = devices.filter((device) => device.position === 'front' && isPhotoInput(device));
  return {
    rear,
    defaultRear,
    front: front.find((device) => device.id === preferredFront?.id) ?? front[0],
  };
}

export function selectCamera<T extends CameraInput>(
  lenses: ReturnType<typeof getCameraLenses<T>>,
  facing: CameraFacing,
  rearId?: string,
): T | undefined {
  const rear = lenses.rear.find((device) => device.id === rearId) ?? lenses.defaultRear;
  return facing === 'front' ? (lenses.front ?? rear) : (rear ?? lenses.front);
}

export function getZoomBounds(min: number, max: number) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max < min) return undefined;
  return { min, max, neutral: Math.max(min, Math.min(1, max)) };
}

type Resolution = { width: number; height: number };

export function selectResolution(resolutions: readonly Resolution[], maxPixels: number) {
  const area = (size: Resolution) => size.width * size.height;
  let best: Resolution | undefined;
  let smallest: Resolution | undefined;
  for (const size of resolutions) {
    if (!smallest || area(size) < area(smallest)) smallest = size;
    if (area(size) <= maxPixels && (!best || area(size) > area(best))) best = size;
  }
  return best ?? smallest;
}
