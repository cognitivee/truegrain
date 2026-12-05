export type CameraLifecycleEvent =
  | 'configured'
  | 'started'
  | 'stopped'
  | 'error'
  | 'preview-started'
  | 'preview-stopped'
  | 'timer-armed'
  | 'timer-cancelled';

type Snapshot = { key: string; eligible: boolean; configured: boolean; started: boolean };

// Check the generation again when the timer fires; callbacks can cancel it
// before React commits their state updates.
export function createCameraRecovery(
  schedule: (callback: () => void, delay: number) => ReturnType<typeof setTimeout> = setTimeout,
  cancel: (timer: ReturnType<typeof setTimeout>) => void = clearTimeout,
) {
  let snapshot: Snapshot = { key: '', eligible: false, configured: false, started: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let token = 0;
  let succeeded = false;
  const clear = () => {
    token += 1;
    if (timer === undefined) return false;
    cancel(timer);
    timer = undefined;
    return true;
  };
  return {
    update(next: Snapshot) {
      if (snapshot.key !== next.key) succeeded = false;
      if (next.configured && next.started) succeeded = true;
      if (snapshot.key !== next.key || !next.eligible || succeeded) clear();
      snapshot = next;
    },
    event(key: string, event: CameraLifecycleEvent) {
      if (key !== snapshot.key) return false;
      if (event === 'configured') snapshot.configured = true;
      if (event === 'started') snapshot.started = true;
      if (event === 'stopped') snapshot.started = false;
      if (snapshot.configured && snapshot.started) succeeded = true;
      return succeeded ? clear() : false;
    },
    arm(key: string, onTimeout: () => void) {
      clear();
      if (key !== snapshot.key || !snapshot.eligible || succeeded) return false;
      const armedToken = token;
      timer = schedule(() => {
        if (token !== armedToken) return;
        timer = undefined;
        if (snapshot.key === key && snapshot.eligible && !succeeded) onTimeout();
      }, 8000);
      return true;
    },
    cancel: clear,
  };
}
