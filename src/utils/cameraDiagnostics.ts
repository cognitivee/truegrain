import type { AndroidHdrModes } from './photoHdr';
import type { SessionPhase } from './cameraSession';

export interface CameraDiagnosticEvent {
  attempt: number;
  camera: string | null;
  event:
    | 'attempt'
    | 'configured'
    | 'opened'
    | 'first-frame'
    | 'closed'
    | 'error'
    | 'timeout'
    | 'teardown-error';
  phase: SessionPhase;
  elapsedMs: number;
  conservative: boolean;
  hdrRequested: boolean;
  reason?: string;
}

export interface CameraModes extends AndroidHdrModes {
  id: string;
}

export function diagnosticCameraId(id: string | undefined): string | null {
  return id && /^\d{1,12}$/.test(id) ? id : null;
}

// Never export exception messages, filenames or vendor identifiers.
export function cameraErrorReason(cause: unknown): string {
  if (!(cause instanceof Error)) return 'unknown';
  const message = cause.message.toLowerCase();
  if (/permission|securityexception|denied/.test(message)) return 'permission';
  if (/already in use|camera.in.use|max.cameras.in.use/.test(message)) return 'busy';
  if (/disconnect|no longer available|no available camera/.test(message)) return 'disconnected';
  if (/bind|configure|surface|stream combination/.test(message)) return 'configuration';
  return 'camera-error';
}
