// VisionCamera 5.2.5 calls ProcessCameraProvider.unbindAll() on Android.
// Serialize configuration, capture and teardown across camera screen mounts.
export function createCameraQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(operation: () => Promise<T>): Promise<T> => {
    const next = tail.then(operation);
    tail = next.catch(() => undefined);
    return next;
  };
}

type SessionEvent =
  'configured' | 'opened' | 'first-frame' | 'preview-stopped' | 'closed' | 'error';
export type SessionPhase = 'configuration' | 'opening' | 'preview' | 'streaming';

export function updateCameraSession(
  state: { configured: boolean; opened: boolean; previewing: boolean },
  event: SessionEvent,
) {
  switch (event) {
    case 'configured':
      return { ...state, configured: true };
    case 'opened':
      return { ...state, opened: true };
    case 'first-frame':
      return { ...state, previewing: true };
    case 'preview-stopped':
      return { ...state, previewing: false };
    case 'closed':
      return { ...state, opened: false, previewing: false };
    case 'error':
      return { configured: false, opened: false, previewing: false };
  }
}

export type SessionState = ReturnType<typeof updateCameraSession>;
export const initialSession: SessionState = { configured: false, opened: false, previewing: false };

export function sessionPhase(state: SessionState): SessionPhase {
  if (!state.configured) return 'configuration';
  if (!state.opened) return 'opening';
  return state.previewing ? 'streaming' : 'preview';
}

export function createSessionToken() {
  let active = true;
  return {
    isCurrent: () => active,
    invalidate: () => {
      active = false;
    },
  };
}

// Attempt both operations even if stop fails. Dispose only after the provider
// has finished unbinding so the next queued attempt can safely open.
export async function releaseCameraSession(session: {
  stop(): Promise<unknown>;
  configure(connections: []): Promise<unknown>;
  dispose(): void;
}) {
  try {
    try {
      await session.stop();
    } finally {
      await session.configure([]);
    }
  } finally {
    session.dispose();
  }
}
export function createCameraOwnership() {
  const run = createCameraQueue();
  type Owner = { close: () => Promise<void> };
  let current: Owner | undefined;

  // acquire/release run inside the same queue as backend operations.
  async function release(owner: Owner) {
    if (current !== owner) return;
    await owner.close();
    current = undefined;
  }

  return {
    run,
    async acquire(close: Owner['close']) {
      if (current) await release(current);
      const owner = { close };
      current = owner;
      return () => release(owner);
    },
  };
}

const ownership = createCameraOwnership();
export const runCameraOperation = ownership.run;
export const acquireCameraEngine = ownership.acquire;

// CameraX releases its use cases before the framework camera ID necessarily
// becomes available. Let Camera2 wait on the actual availability callback.
let lastVisionInput: string | undefined;
export function rememberVisionInput(id: string) {
  lastVisionInput = id;
}

export function previousVisionInput() {
  return lastVisionInput ?? null;
}
