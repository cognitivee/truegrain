export type CameraDiagnosticEvent = 'error' | 'timeout' | 'ready' | 'attempt';

// Android camera IDs are normally numeric. Avoid logging vendor identifiers or
// VisionCamera's fallback object string when a Camera2 ID is unavailable.
export function diagnosticCameraId(id: string | undefined): string | null {
  return id && /^\d{1,12}$/.test(id) ? id : null;
}

// A new camera key denotes a switch, a changed configuration, or a manual retry.
export function createCameraDiagnosticGate() {
  let currentKey: string | undefined;
  const events = new Set<CameraDiagnosticEvent>();
  let emitted = 0;
  return (key: string, event: CameraDiagnosticEvent): boolean => {
    if (key !== currentKey) {
      currentKey = key;
      events.clear();
    }
    if (emitted >= 64 || events.has(event)) return false;
    events.add(event);
    emitted += 1;
    return true;
  };
}
