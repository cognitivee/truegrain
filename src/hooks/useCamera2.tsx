import { requireNativeView, requireOptionalNativeModule } from 'expo';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Component,
  type RefAttributes,
} from 'react';
import { Platform, StyleSheet, type NativeSyntheticEvent, type ViewProps } from 'react-native';

import type { CameraFacing, FlashMode } from '@/types/camera';
import type { Capture } from '@/types/media';
import {
  advanceCameraEvidence,
  camera2LensInventory,
  selectCamera2,
  type Camera2Candidate,
  type Camera2Evidence,
  type Camera2Resolution,
} from '@/utils/camera2Inventory';
import {
  acquireCameraEngine,
  previousVisionInput,
  runCameraOperation,
} from '@/utils/cameraSession';
import { getZoomBounds } from '@/utils/cameraLenses';

type Capture2 = Capture & { sceneApplied: boolean | null };
type Event<T = object> = NativeSyntheticEvent<{ cameraId: string; requestKey: number } & T>;
interface PreviewProps extends ViewProps {
  cameraId: string;
  requestKey: number;
  active: boolean;
  jpegWidth: number;
  jpegHeight: number;
  onState: (event: Event<{ state: string }>) => void;
  onFirstFrame: (event: Event) => void;
  onError: (event: Event<{ message: string }>) => void;
}
type PreviewHandle = Component<PreviewProps> & {
  captureAsync(flash: FlashMode, hdr: boolean): Promise<Capture2>;
  focusAsync(x: number, y: number): Promise<void>;
  controlsAsync(
    zoom: number,
    exposure: number,
    torch: boolean,
    aeLocked: boolean,
    afLocked: boolean,
  ): Promise<void>;
};
interface Camera2Module {
  discoverCamera2Async(additional: boolean, refresh: boolean): Promise<Camera2Candidate[]>;
  setCamera2EnabledAsync(active: boolean, previousInput: string | null): Promise<void>;
}

const registered =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<Camera2Module>('RawPoseCameraDiagnostics')
    : null;
const native =
  typeof registered?.discoverCamera2Async === 'function' &&
  typeof registered.setCamera2EnabledAsync === 'function'
    ? registered
    : null;
const Camera2Preview = native
  ? requireNativeView<PreviewProps & RefAttributes<PreviewHandle>>('RawPoseCameraDiagnostics')
  : null;

const evidence = new Map<string, Camera2Evidence>();
let sequence = 0;
const defaults = { zoom: 1, exposure: 0, torch: false, aeLocked: false, afLocked: false };

export function useCamera2({
  active,
  facing,
  preferredId,
  hdr,
  onFailure,
}: {
  active: boolean;
  facing: CameraFacing;
  preferredId?: string;
  hdr: boolean;
  onFailure: (message: string) => void;
}) {
  const view = useRef<PreviewHandle>(null);
  const enableToken = useMemo(() => ({ active }), [active]);
  const [enabledToken, setEnabledToken] = useState<typeof enableToken>();
  const enabled = enabledToken === enableToken && active;
  const [inventory, setInventory] = useState<Camera2Candidate[]>([]);
  const [includeAdditional, setIncludeAdditional] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ token: object; message: string }>();
  const lookup = useRef(0);
  const cancelDiscovery = useCallback(() => {
    lookup.current++;
  }, []);
  const searchAdditional = useRef(false);
  const device = selectCamera2(inventory, facing, preferredId);
  const [retry, setRetry] = useState(0);
  const [resolution, setResolution] = useState<{ id: string; size: Camera2Resolution }>();
  const selectedResolution = resolution?.id === device?.id ? resolution?.size : undefined;
  const key = useMemo(() => {
    // A → B → A still has distinct keys for native callbacks.
    void retry;
    void device?.id;
    void selectedResolution;
    void enableToken;
    return ++sequence;
  }, [device?.id, enableToken, retry, selectedResolution]);

  const [previewKey, setPreviewKey] = useState<number>();
  const [stage, setStage] = useState<{ key: number; value: Camera2Evidence }>();
  const [streamError, setStreamError] = useState<{ key: number; message: string }>();
  const [lastScene, setLastScene] = useState<{ cameraId: string; value: boolean | null }>();
  const [isCapturing, setCapturing] = useState(false);
  const capturing = useRef(false);
  const [settings, setSettings] = useState<{ key: number; values: typeof defaults }>();
  const bounds = device ? getZoomBounds(device.minZoom, device.maxZoom) : undefined;
  const controls =
    settings?.key === key ? settings.values : { ...defaults, zoom: bounds?.neutral ?? 1 };
  const isReady = enabled && previewKey === key && streamError?.key !== key;
  const error =
    failure?.token === enableToken
      ? failure?.message
      : streamError?.key === key
        ? streamError.message
        : undefined;

  useLayoutEffect(() => {
    if (!enableToken.active || !native) return;
    const module = native;
    let current = true;
    let release: (() => Promise<void>) | undefined;
    void runCameraOperation(async () => {
      if (!current) return;
      release = await acquireCameraEngine(() => module.setCamera2EnabledAsync(false, null));
      if (!current) return;
      await module.setCamera2EnabledAsync(true, previousVisionInput());
      if (current) setEnabledToken(enableToken);
    }).catch((cause: unknown) => {
      if (!current) return;
      const message = cause instanceof Error ? cause.message : 'Camera2 unavailable';
      setFailure({ token: enableToken, message });
      onFailure(message);
    });
    return () => {
      current = false;
      cancelDiscovery();
      void runCameraOperation(async () => {
        await release?.();
      }).catch(() => undefined);
    };
  }, [cancelDiscovery, enableToken, onFailure]);

  const discover = useCallback(
    async (additional: boolean, refresh: boolean) => {
      if (!native || !active) return;
      const request = ++lookup.current;
      setBusy(true);
      try {
        const list = await native.discoverCamera2Async(additional, refresh);
        if (lookup.current !== request) return;
        searchAdditional.current = additional;
        setInventory(list);
        setIncludeAdditional(additional);
        return list;
      } catch (error) {
        if (lookup.current === request) throw error;
      } finally {
        if (lookup.current === request) setBusy(false);
      }
    },
    [active],
  );

  useEffect(() => {
    if (!enabled) return;
    void discover(searchAdditional.current, false)
      .then((list) => {
        if (list?.length === 0) {
          const message = 'Camera2 reported no public photo input';
          setFailure({ token: enableToken, message });
          onFailure(message);
        }
      })
      .catch(() => {
        if (!enableToken.active) return;
        const message = 'Camera2 discovery failed';
        setFailure({ token: enableToken, message });
        onFailure(message);
      });
  }, [discover, enableToken, enabled, onFailure]);

  useEffect(() => {
    if (!enabled || !device || isReady || error) return;
    const listener = setTimeout(() => onFailure('Camera2 did not deliver a preview'), 17000);
    return () => clearTimeout(listener);
  }, [device, enabled, error, isReady, key, onFailure]);

  useEffect(() => {
    if (!isReady) return;
    void view.current
      ?.controlsAsync(
        controls.zoom,
        controls.exposure,
        controls.torch,
        controls.aeLocked,
        controls.afLocked,
      )
      .catch(() => undefined);
  }, [
    isReady,
    controls.zoom,
    controls.exposure,
    controls.torch,
    controls.aeLocked,
    controls.afLocked,
  ]);

  function updateSettings(change: Partial<typeof defaults>) {
    setSettings((old) => ({
      key,
      values: {
        ...(old?.key === key ? old.values : { ...defaults, zoom: bounds?.neutral ?? 1 }),
        ...change,
      },
    }));
  }

  function record(value: Camera2Evidence) {
    if (!device) return;
    const observed = advanceCameraEvidence(evidence.get(device.id) ?? 'metadata', value);
    evidence.set(device.id, observed);
    setStage({ key, value: observed });
  }
  const matches = (event: Event) =>
    event.nativeEvent.requestKey === key && event.nativeEvent.cameraId === device?.id;
  const preview =
    enabled && Camera2Preview && device ? (
      <Camera2Preview
        ref={view}
        style={StyleSheet.absoluteFill}
        active
        cameraId={device.id}
        requestKey={key}
        jpegWidth={selectedResolution?.width ?? 0}
        jpegHeight={selectedResolution?.height ?? 0}
        onState={(event) => {
          if (matches(event) && event.nativeEvent.state === 'opened') record('opened');
        }}
        onFirstFrame={(event) => {
          if (!matches(event)) return;
          record('preview');
          setPreviewKey(key);
        }}
        onError={(event) => {
          if (!matches(event) || !enabled) return;
          setStreamError({ key, message: event.nativeEvent.message });
          onFailure(event.nativeEvent.message);
        }}
      />
    ) : null;

  return {
    available: native !== null,
    device,
    preview,
    isReady,
    isCapturing,
    error,
    busy,
    discover,
    includeAdditional,
    evidence: stage?.key === key ? stage.value : (evidence.get(device?.id ?? '') ?? 'metadata'),
    rear: camera2LensInventory(inventory, 'back', false),
    front: camera2LensInventory(inventory, 'front', false)[0],
    additional: includeAdditional
      ? inventory.filter(
          (input) => !camera2LensInventory(inventory, input.position, false).includes(input),
        )
      : [],
    statusFor: (id: string) => evidence.get(id) ?? 'metadata',
    hdrSupported: device?.sceneHdr === true,
    sessionHdrEnabled: lastScene && lastScene.cameraId === device?.id ? lastScene.value : null,
    zoomBounds: bounds,
    readZoom: () => controls.zoom,
    setZoom: (value: number) => {
      if (bounds && Number.isFinite(value))
        updateSettings({ zoom: Math.max(bounds.min, Math.min(bounds.max, value)) });
    },
    focus: (x: number, y: number) => {
      if (isReady && device?.tapFocus && !controls.afLocked)
        void view.current?.focusAsync(x, y).catch(() => undefined);
    },
    retryCamera: () => {
      setFailure(undefined);
      setRetry((value) => value + 1);
    },
    controls,
    updateSettings,
    selectedResolution,
    setResolution: (size?: Camera2Resolution) =>
      setResolution(size && device ? { id: device.id, size } : undefined),
    async suspend() {
      if (native) await runCameraOperation(() => native.setCamera2EnabledAsync(false, null));
    },
    async capture(flash: FlashMode): Promise<Capture | undefined> {
      if (!isReady || !view.current || capturing.current) return;
      capturing.current = true;
      setCapturing(true);
      try {
        const output = await view.current.captureAsync(
          flash,
          hdr && flash === 'off' && !controls.torch && !controls.aeLocked,
        );
        record('jpeg');
        if (device) setLastScene({ cameraId: device.id, value: output.sceneApplied });
        return output;
      } catch (error) {
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === 'ERR_CAMERA2_STOPPED'
        )
          return;
        throw error;
      } finally {
        capturing.current = false;
        setCapturing(false);
      }
    },
  };
}
