import { requireOptionalNativeModule } from 'expo';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import type { CameraDiagnosticEvent, CameraModes } from '@/utils/cameraDiagnostics';

interface CameraDiagnosticsModule {
  getModesAsync(): Promise<CameraModes[]>;
  exportAsync(session: string[]): Promise<void>;
}
const native =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<CameraDiagnosticsModule>('RawPoseCameraDiagnostics')
    : null;
const history: string[] = [];

export function recordCameraDiagnostic(event: CameraDiagnosticEvent) {
  if (!native) return;
  history.push(JSON.stringify(event));
  if (history.length > 64) history.shift();
}

export function useCameraDiagnostics(enabled: boolean) {
  const [modes, setModes] = useState<CameraModes[]>([]);
  useEffect(() => {
    if (!enabled || !native) return;
    let active = true;
    native.getModesAsync().then(
      (result) => {
        if (active) setModes(result);
      },
      () => {
        if (active) setModes([]);
      },
    );
    return () => {
      active = false;
    };
  }, [enabled]);
  const exportDiagnostics = useCallback(async () => {
    await native?.exportAsync([...history]);
  }, []);
  return { modes, exportDiagnostics, canExport: native !== null };
}
