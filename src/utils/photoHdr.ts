import type { HdrSupport } from '../types/camera';

// Android maps this capability to CameraX JPEG Ultra HDR, not scene HDR.
// The negotiated session can still decline the request.
export function photoHdrSupport(advertised: boolean | undefined): HdrSupport {
  return advertised === undefined ? 'unknown' : advertised ? 'supported' : 'unsupported';
}

export function shouldRequestPhotoHdr(
  requested: boolean,
  conservative: boolean,
  advertised: boolean | undefined,
): boolean {
  return requested && !conservative && advertised === true;
}
