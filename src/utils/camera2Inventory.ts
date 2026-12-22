import type { CameraFacing } from '../types/camera';

export interface Camera2Resolution {
  width: number;
  height: number;
}

export interface Camera2Candidate {
  id: string;
  position: CameraFacing;
  public: boolean;
  isVirtualDevice: boolean;
  physicalIds: string[];
  focalMm: number | null;
  sensorWidthMm: number | null;
  sensorHeightMm: number | null;
  diagonalFov: number | null;
  minZoom: number;
  maxZoom: number;
  hasFlash: boolean;
  autoFlash: boolean;
  torch: boolean;
  aeLock: boolean;
  afLock: boolean;
  tapFocus: boolean;
  exposureMin: number;
  exposureMax: number;
  exposureStep: number;
  sceneHdr: boolean;
  jpegR: boolean;
  resolutions: Camera2Resolution[];
}

export type Camera2Evidence = 'metadata' | 'opened' | 'preview' | 'jpeg';
const order: Camera2Evidence[] = ['metadata', 'opened', 'preview', 'jpeg'];

export function advanceCameraEvidence(previous: Camera2Evidence, next: Camera2Evidence) {
  return order.indexOf(next) > order.indexOf(previous) ? next : previous;
}

export function selectCamera2(
  inventory: Camera2Candidate[],
  facing: CameraFacing,
  preferredId?: string,
) {
  const matching = inventory.filter((camera) => camera.position === facing);
  const primary = camera2LensInventory(inventory, facing, false);
  return (
    matching.find((camera) => camera.id === preferredId) ??
    primary[0] ??
    matching.find((camera) => camera.public) ??
    inventory.find((camera) => camera.public && camera.position === 'back') ??
    inventory.find((camera) => camera.public) ??
    matching[0] ??
    inventory[0]
  );
}

export function camera2LensInventory(
  inventory: Camera2Candidate[],
  facing: CameraFacing,
  includeAdditional: boolean,
) {
  const cameras = inventory.filter((camera) => camera.position === facing);
  const publicMembers = new Set(
    inventory
      .filter((camera) => camera.public && camera.isVirtualDevice)
      .flatMap((camera) => camera.physicalIds),
  );
  return cameras.filter(
    (camera) =>
      includeAdditional ||
      (camera.public && (camera.isVirtualDevice || !publicMembers.has(camera.id))),
  );
}

export function camera2LensLabel(camera: Camera2Candidate, index: number) {
  if (camera.isVirtualDevice) return `Rear ${index + 1} auto`;
  const angle = camera.diagonalFov;
  if (angle === null) return `Rear ${index + 1}`;
  const role = angle >= 92 ? 'Ultrawide' : angle <= 55 ? 'Telephoto' : 'Wide';
  return `${role} ${index + 1}`;
}
