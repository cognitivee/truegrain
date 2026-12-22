import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import {
  CommonResolutions,
  VisionCamera,
  useCameraDevice,
  useCameraDevices,
  useCameraPermission,
  useOrientation,
  type CameraController,
  type CameraPreviewOutput,
  type CameraSession,
  type ListenerSubscription,
} from 'react-native-vision-camera';

import { recordCameraDiagnostic } from '@/hooks/useCameraDiagnostics';
import type { CameraFacing, FlashMode } from '@/types/camera';
import {
  cameraErrorReason,
  diagnosticCameraId,
  type CameraDiagnosticEvent,
} from '@/utils/cameraDiagnostics';
import {
  getCameraLenses,
  getZoomBounds,
  selectCamera,
  selectResolution,
} from '@/utils/cameraLenses';
import {
  acquireCameraEngine,
  runCameraOperation,
  rememberVisionInput,
  createSessionToken,
  initialSession,
  releaseCameraSession,
  sessionPhase,
  updateCameraSession,
} from '@/utils/cameraSession';

const STARTUP_TIMEOUT_MS = 8000;
let attemptSequence = 0;

interface CameraOptions {
  facing: CameraFacing;
  rearId?: string;
  isActive: boolean;
  hdrEnabled: boolean;
}

interface Attempt {
  previewOutput: CameraPreviewOutput;
  onPreviewStarted: () => void;
  onPreviewStopped: () => void;
  close: () => Promise<void>;
  id: number;
}

export function useProCamera({ facing, rearId, isActive, hdrEnabled }: CameraOptions) {
  const permission = useCameraPermission();
  const devices = useCameraDevices();
  const preferredRear = useCameraDevice('back');
  const preferredFront = useCameraDevice('front');
  const orientation = useOrientation('device') ?? 'up';
  const lenses = useMemo(
    () => getCameraLenses(devices, preferredRear, preferredFront),
    [devices, preferredRear, preferredFront],
  );
  const device = selectCamera(lenses, facing, rearId);

  const [retry, setRetry] = useState({ conservative: false });
  const [status, setStatus] = useState<{
    ready: boolean;
    configuration?: object;
    hdr: boolean | null;
    error?: string;
    controller?: CameraController;
    attempt?: Attempt;
  }>({ ready: false, hdr: null });
  const [isCapturing, setCapturing] = useState(false);
  const capturePending = useRef(false);
  const activeAttempt = useRef<Attempt | null>(null);
  const photoOutputRef = useRef<ReturnType<typeof VisionCamera.createPhotoOutput> | null>(null);
  const conservative = retry.conservative;
  const hdrSupported = device?.supportsPhotoHDR === true;
  const requestHdr = hdrEnabled && hdrSupported && !conservative;
  const active = isActive && permission.hasPermission;
  const configuration = useMemo(
    () => ({ active, device, requestHdr, retry }),
    [active, device, requestHdr, retry],
  );

  useLayoutEffect(() => {
    if (!configuration.active || !configuration.device) return;
    const {
      device,
      requestHdr,
      retry: { conservative },
    } = configuration;
    const token = createSessionToken();
    const id = ++attemptSequence;
    let startedAt = performance.now();
    let previewOutput: CameraPreviewOutput;
    let session: CameraSession | undefined;
    let listeners: ListenerSubscription[] = [];
    let controller: CameraController | undefined;
    let current = initialSession;
    let negotiatedHdr: boolean | null = null;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let closing: Promise<void> | undefined;
    let releaseOwner: (() => Promise<void>) | undefined;
    let reachedStreaming = false;
    const logged = new Set<CameraDiagnosticEvent['event']>();

    function log(event: CameraDiagnosticEvent['event'], reason?: string) {
      if (logged.has(event)) return;
      logged.add(event);
      recordCameraDiagnostic({
        attempt: id,
        camera: diagnosticCameraId(device?.id),
        event,
        phase: sessionPhase(current),
        elapsedMs: Math.round(performance.now() - startedAt),
        hdrRequested: requestHdr,
        conservative,
        reason,
      });
    }

    function close() {
      token.invalidate();
      clearTimeout(timeout);
      if (activeAttempt.current === attempt) {
        activeAttempt.current = null;
        photoOutputRef.current = null;
      }
      closing ??= runCameraOperation(async () => {
        await releaseOwner?.();
      }).catch((error: unknown) => {
        log('teardown-error', cameraErrorReason(error));
        throw error;
      });
      return closing;
    }

    function fail(event: 'error' | 'timeout', cause?: unknown) {
      if (!token.isCurrent()) return;
      log(event, event === 'timeout' ? 'no-preview' : cameraErrorReason(cause));
      const canRecover = Platform.OS === 'android' && !conservative && !reachedStreaming;
      setStatus({
        configuration,
        ready: false,
        hdr: false,
        error:
          event === 'timeout'
            ? 'The camera did not start its preview.'
            : cause instanceof Error
              ? cause.message
              : 'The camera session failed.',
      });
      void close().catch(() => undefined);
      if (canRecover) setRetry({ conservative: true });
    }

    function update(event: Parameters<typeof updateCameraSession>[1]) {
      if (!token.isCurrent()) return;
      current = updateCameraSession(current, event);
      if (event !== 'preview-stopped' && event !== 'error') log(event);
      const ready = sessionPhase(current) === 'streaming';
      if (ready) {
        reachedStreaming = true;
        clearTimeout(timeout);
        timeout = undefined;
      } else if (timeout === undefined) {
        timeout = setTimeout(() => fail('timeout'), STARTUP_TIMEOUT_MS);
      }
      setStatus({ configuration, attempt, controller, ready, hdr: negotiatedHdr });
    }

    const attempt: Attempt = {
      id,
      get previewOutput() {
        return previewOutput;
      },
      close,
      onPreviewStarted: () => update('first-frame'),
      onPreviewStopped: () => update('preview-stopped'),
    };
    activeAttempt.current = attempt;

    const setup = runCameraOperation(async () => {
      if (!token.isCurrent()) return;
      releaseOwner = await acquireCameraEngine(async () => {
        token.invalidate();
        clearTimeout(timeout);
        listeners.forEach((listener) => listener.remove());
        listeners = [];
        if (session) await releaseCameraSession(session);
      });
      if (!token.isCurrent()) return;
      startedAt = performance.now();
      log('attempt');
      previewOutput = VisionCamera.createPreviewOutput();
      timeout = setTimeout(() => fail('timeout'), STARTUP_TIMEOUT_MS);
      const resolutions = device.getSupportedResolutions('photo');
      const maxPixels =
        Platform.OS === 'android' ? (conservative ? 4_000_000 : 12_000_000) : Infinity;
      const targetResolution =
        selectResolution(resolutions, maxPixels) ?? CommonResolutions.UHD_4_3;
      const photoOutput = VisionCamera.createPhotoOutput({
        targetResolution,
        containerFormat: 'jpeg',
        quality: 0.95,
        qualityPrioritization: conservative ? 'balanced' : 'quality',
      });
      photoOutputRef.current = photoOutput;
      // Mount the TextureView before configuring so CameraX can attach its surface.
      setStatus({ configuration, attempt, ready: false, hdr: null });
      session = await VisionCamera.createCameraSession(false);
      if (!token.isCurrent()) return;
      listeners = [
        session.addOnStartedListener(() => update('opened')),
        session.addOnStoppedListener(() => update('closed')),
        session.addOnErrorListener((error) => fail('error', error)),
      ];
      if (Platform.OS === 'android') rememberVisionInput(device.id);
      [controller] = await session.configure([
        {
          input: device,
          outputs: [
            { output: previewOutput, mirrorMode: 'auto' },
            { output: photoOutput, mirrorMode: 'off' },
          ],
          constraints: requestHdr
            ? [{ resolutionBias: photoOutput }, { photoHDR: true }]
            : [{ resolutionBias: photoOutput }],
          initialZoom: getZoomBounds(device.minZoom, device.maxZoom)?.neutral,
          onSessionConfigSelected: (config) => {
            if (token.isCurrent()) negotiatedHdr = config.isPhotoHDREnabled;
          },
        },
      ]);
      if (!token.isCurrent()) return;
      if (!controller) throw new Error('The camera session returned no controller.');
      update('configured');
      await session.start();
    });

    void setup.catch((error: unknown) => fail('error', error));
    return () => {
      // Surface and capture gates are closed synchronously, even when native teardown is queued.
      void close().catch(() => undefined);
    };
  }, [configuration]);

  const current = status.configuration === configuration ? status : undefined;
  const preview = current?.attempt;
  const controller = current?.controller;
  const ready = current?.ready === true;
  const zoomBounds = controller ? getZoomBounds(controller.minZoom, controller.maxZoom) : undefined;
  const latestZoom = useRef<{ attempt: Attempt; target: number } | null>(null);
  const zoomPending = useRef(false);

  useEffect(() => {
    if (preview) preview.previewOutput.outputOrientation = orientation;
    if (photoOutputRef.current) photoOutputRef.current.outputOrientation = orientation;
  }, [orientation, preview]);

  const readZoom = () =>
    latestZoom.current?.attempt === preview
      ? (latestZoom.current?.target ?? 1)
      : (controller?.zoom ?? 1);
  const setZoom = (value: number) => {
    if (!ready || !controller || !zoomBounds || !preview || !Number.isFinite(value)) return;
    latestZoom.current = {
      attempt: preview,
      target: Math.max(zoomBounds.min, Math.min(value, zoomBounds.max)),
    };
    if (zoomPending.current) return;
    zoomPending.current = true;
    const apply = async () => {
      try {
        while (latestZoom.current?.attempt === preview && activeAttempt.current === preview) {
          const request = latestZoom.current;
          await runCameraOperation(async () => {
            if (activeAttempt.current === preview) await controller.setZoom(request.target);
          });
          if (latestZoom.current === request) break;
        }
      } catch {
        // A lens switch can invalidate an in-flight zoom. Shutter readiness
        // continues to follow the current session's preview and camera state.
        if (activeAttempt.current === preview) latestZoom.current = null;
      } finally {
        zoomPending.current = false;
      }
    };
    void apply();
  };

  const capture = useCallback(
    async (flash: FlashMode) => {
      const attempt = activeAttempt.current;
      const photoOutput = photoOutputRef.current;
      if (!attempt || !ready || attempt !== preview || !photoOutput || capturePending.current)
        return;
      capturePending.current = true;
      setCapturing(true);
      try {
        return await runCameraOperation(async () => {
          if (activeAttempt.current !== attempt) return;
          const photo = await photoOutput.capturePhotoToFile(
            { flashMode: device?.hasFlash ? flash : 'off' },
            {},
          );
          if (activeAttempt.current !== attempt) return;
          const rotated = photo.orientation === 'left' || photo.orientation === 'right';
          return {
            uri: photo.filePath.startsWith('file://') ? photo.filePath : `file://${photo.filePath}`,
            width: rotated ? photo.height : photo.width,
            height: rotated ? photo.width : photo.height,
            capturedAt: Date.now(),
            mirrored: photo.isMirrored,
          };
        });
      } catch (cause) {
        if (activeAttempt.current === attempt) throw cause;
      } finally {
        capturePending.current = false;
        setCapturing(false);
      }
    },
    [device, preview, ready],
  );

  const retryCamera = useCallback(() => setRetry({ conservative: false }), []);
  const suspend = useCallback(async () => {
    if (activeAttempt.current) await activeAttempt.current.close();
    // Also wait for teardown already queued by an error or a navigation change.
    await runCameraOperation(async () => undefined);
  }, []);

  return {
    ...permission,
    device,
    lenses,
    preview,
    zoomBounds,
    readZoom,
    setZoom,
    capture,
    suspend,
    retryCamera,
    isReady: ready,
    isCapturing,
    hdrSupported,
    sessionHdrEnabled: conservative ? false : (current?.hdr ?? null),
    error: current?.error,
  };
}
