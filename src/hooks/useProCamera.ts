import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { makeMutable, type SharedValue } from 'react-native-reanimated';
import {
  CommonResolutions,
  useCameraPermission,
  usePhotoOutput,
  type CameraDevice,
  type CameraSessionConfig,
  type CameraProps,
  type CapturePhotoSettings,
  type Constraint,
  type Size,
} from 'react-native-vision-camera';

import type { FlashMode, HdrSupport } from '@/types/camera';
import type { Capture } from '@/types/media';
import { neutralZoom } from '@/utils/cameraLenses';
import type { CameraLifecycleEvent } from '@/utils/cameraRecovery';
import { photoHdrSupport, shouldRequestPhotoHdr } from '@/utils/photoHdr';

const DEFAULT_PHOTO_RESOLUTION: Size = CommonResolutions.UHD_4_3;
const CAPTURE_QUALITY = 0.95;

interface UseProCameraOptions {
  device: CameraDevice | undefined;
  liveFilm: boolean;
  conservative: boolean;
  attempt: number;
  flash: FlashMode;
  hdrEnabled: boolean;
  isActive: boolean;
  onLifecycle: (event: CameraLifecycleEvent, cause?: Error) => void;
}

type ProCameraBindings = Omit<CameraProps, 'device'>;

export interface ProCameraApi {
  device: CameraDevice | undefined;
  bindings: ProCameraBindings;
  hasPermission: boolean;
  canRequestPermission: boolean;
  requestPermission: () => Promise<boolean>;
  isReady: boolean;
  isConfigured: boolean;
  isStarted: boolean;
  isCapturing: boolean;
  error: string | null;
  hdrSupport: HdrSupport;
  sessionHdrEnabled: boolean | null;
  targetResolution: Size;
  zoom: SharedValue<number>;
  zoomBounds: { min: number; max: number };
  capture: () => Promise<Capture>;
  clearError: () => void;
}

function pickResolution(device: CameraDevice | undefined, conservative: boolean): Size {
  if (!device) return DEFAULT_PHOTO_RESOLUTION;

  const resolutions = device.getSupportedResolutions('photo');

  if (resolutions.length === 0) return DEFAULT_PHOTO_RESOLUTION;

  const candidates =
    Platform.OS === 'android'
      ? resolutions.filter(
          (size) => size.width * size.height <= (conservative ? 4_000_000 : 12_000_000),
        )
      : resolutions;
  const choices = candidates.length
    ? candidates
    : [...resolutions].sort((a, b) => a.width * a.height - b.width * b.height).slice(0, 1);
  let largest: Size = choices[0] ?? DEFAULT_PHOTO_RESOLUTION;

  for (const candidate of choices) {
    if (candidate.width * candidate.height > largest.width * largest.height) {
      largest = candidate;
    }
  }

  return largest;
}

function toFileUri(filePath: string): string {
  return filePath.startsWith('file://') ? filePath : `file://${filePath}`;
}

/**
 * Owns everything VisionCamera needs for a still-photo workflow: permission
 * state, device and resolution negotiation, HDR constraints and capture.
 * Rendering stays in the screen so this hook has no JSX.
 */
export function useProCamera({
  device,
  liveFilm,
  conservative,
  attempt,
  flash,
  hdrEnabled,
  isActive,
  onLifecycle,
}: UseProCameraOptions): ProCameraApi {
  const permission = useCameraPermission();

  const targetResolution = useMemo(
    () => pickResolution(device, conservative),
    [device, conservative],
  );

  const photoOutput = usePhotoOutput({
    targetResolution,
    containerFormat: 'jpeg',
    quality: CAPTURE_QUALITY,
    qualityPrioritization: 'quality',
  });

  const zoomBounds = useMemo(
    () => ({ min: device?.minZoom ?? 1, max: device?.maxZoom ?? 1 }),
    [device],
  );
  // The old controller can still be attached during teardown. Give each
  // device its own zoom value so resetting the new lens cannot affect it.
  const zoom = useMemo(() => {
    void device;
    void attempt;
    void liveFilm;
    void hdrEnabled;
    void isActive;
    return makeMutable(neutralZoom(zoomBounds.min, zoomBounds.max));
  }, [zoomBounds, device, attempt, liveFilm, hdrEnabled, isActive]);

  const session = useMemo(
    () => ({ device, liveFilm, attempt, hdrEnabled, isActive }),
    [device, liveFilm, attempt, hdrEnabled, isActive],
  );
  const configuration = useMemo(
    () => ({ session, hdrEnabled, attempt }),
    [session, hdrEnabled, attempt],
  );
  const currentConfiguration = useRef(configuration);
  useLayoutEffect(() => {
    currentConfiguration.current = configuration;
  }, [configuration]);
  const [configured, setConfigured] = useState<typeof configuration | null>(null);
  const [started, setStarted] = useState<typeof session | null>(null);
  const isReady = isActive && configured === configuration && started === session;
  const [isCapturing, setIsCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionHdrState, setSessionHdrState] = useState<{
    configuration: typeof configuration;
    enabled: boolean;
  } | null>(null);
  const sessionHdrEnabled =
    sessionHdrState !== null && sessionHdrState.configuration === configuration
      ? sessionHdrState.enabled
      : null;
  const capturingRef = useRef(false);

  const hdrSupport: HdrSupport = photoHdrSupport(device?.supportsPhotoHDR);

  const constraints = useMemo<Constraint[]>(() => {
    const next: Constraint[] = [{ resolutionBias: photoOutput }];

    if (shouldRequestPhotoHdr(hdrEnabled, conservative, device?.supportsPhotoHDR)) {
      next.push({ photoHDR: true });
    }

    return next;
  }, [conservative, device, hdrEnabled, photoOutput]);

  const outputs = useMemo(() => [photoOutput], [photoOutput]);

  const handleStarted = useCallback(() => {
    if (currentConfiguration.current !== configuration) return;
    onLifecycle('started');
    setStarted(session);
    setError(null);
  }, [session, configuration, onLifecycle]);

  const handleStopped = useCallback(() => {
    if (currentConfiguration.current !== configuration) return;
    onLifecycle('stopped');
    setStarted((current) => (current === session ? null : current));
  }, [session, configuration, onLifecycle]);

  const handleError = useCallback(
    (cause: Error) => {
      if (currentConfiguration.current !== configuration) return;
      onLifecycle('error', cause);
      // A controller promise can reject after onStarted has already arrived.
      // Persistent startup failure is surfaced by the bounded timeout; capture
      // failures are reported separately by capture().
      if (!isActive || cause.message.includes('Camera is not active')) return;
      setError(cause.message);
    },
    [configuration, isActive, onLifecycle],
  );

  const handleConfigured = useCallback(() => {
    if (currentConfiguration.current !== configuration) return;
    onLifecycle('configured');
    setConfigured(configuration);
    setError(null);
  }, [configuration, onLifecycle]);

  const handleSessionConfigSelected = useCallback(
    (config: CameraSessionConfig) => {
      if (currentConfiguration.current !== configuration) return;
      setSessionHdrState({
        configuration,
        enabled: config.isPhotoHDREnabled,
      });
    },
    [configuration],
  );

  const capture = useCallback(async (): Promise<Capture> => {
    if (!device) {
      throw new Error('No camera device is available on this phone.');
    }
    if (!isReady) throw new Error('The camera is still switching. Try again once it is ready.');

    if (capturingRef.current) {
      throw new Error('A capture is already in progress.');
    }

    const settings: CapturePhotoSettings = { flashMode: device.hasFlash ? flash : 'off' };
    capturingRef.current = true;
    setIsCapturing(true);

    try {
      const photo = await photoOutput.capturePhotoToFile(settings, {});
      const rotated = photo.orientation === 'left' || photo.orientation === 'right';

      return {
        uri: toFileUri(photo.filePath),
        width: rotated ? photo.height : photo.width,
        height: rotated ? photo.width : photo.height,
        capturedAt: Math.round(photo.timestamp * 1000),
        mirrored: photo.isMirrored,
        mimeType: 'image/jpeg',
      };
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : 'The camera failed to capture a photo.';
      if (currentConfiguration.current === configuration) setError(message);
      throw new Error(message, { cause });
    } finally {
      capturingRef.current = false;
      setIsCapturing(false);
    }
  }, [configuration, device, flash, isReady, photoOutput]);

  const clearError = useCallback(() => setError(null), []);

  const bindings = useMemo<ProCameraBindings>(
    () => ({
      isActive,
      outputs,
      constraints,
      // VisionCamera sets zoom as soon as the controller exists, before the
      // session necessarily starts. Defer that operation until both callbacks.
      zoom: isReady ? zoom : undefined,
      onStarted: handleStarted,
      onConfigured: handleConfigured,
      onStopped: handleStopped,
      onError: handleError,
      onSessionConfigSelected: handleSessionConfigSelected,
    }),
    [
      constraints,
      handleConfigured,
      handleError,
      handleSessionConfigSelected,
      handleStarted,
      handleStopped,
      isActive,
      isReady,
      outputs,
      zoom,
    ],
  );

  return {
    device,
    bindings,
    hasPermission: permission.hasPermission,
    canRequestPermission: permission.canRequestPermission,
    requestPermission: permission.requestPermission,
    isReady,
    isConfigured: configured === configuration,
    isStarted: started === session,
    isCapturing,
    error,
    hdrSupport,
    sessionHdrEnabled,
    targetResolution,
    zoom,
    zoomBounds,
    capture,
    clearError,
  };
}
