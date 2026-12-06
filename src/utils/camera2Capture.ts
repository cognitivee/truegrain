export function camera2CaptureIsValid(
  capture: { uri: string; cameraId: string; width: number; height: number; bytes: number },
  selectedId: string,
): boolean {
  return (
    capture.cameraId === selectedId &&
    capture.uri.startsWith('file://') &&
    Number.isSafeInteger(capture.width) &&
    capture.width > 0 &&
    Number.isSafeInteger(capture.height) &&
    capture.height > 0 &&
    Number.isSafeInteger(capture.bytes) &&
    capture.bytes > 0
  );
}
