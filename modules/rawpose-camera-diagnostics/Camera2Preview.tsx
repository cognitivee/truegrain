import { requireNativeView } from 'expo';
import type { Component, RefAttributes } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

export type Camera2State = 'opening' | 'preview_started' | 'closing' | 'closed';
export type Camera2Capture = {
  uri: string;
  cameraId: string;
  width: number;
  height: number;
  bytes: number;
};
export type Camera2PreviewProps = ViewProps & {
  cameraId: string;
  active?: boolean;
  onState?: (event: NativeSyntheticEvent<{ cameraId: string; state: Camera2State }>) => void;
  onError?: (event: NativeSyntheticEvent<{ cameraId: string; message: string }>) => void;
  onAspectRatio?: (event: NativeSyntheticEvent<{ cameraId: string; aspectRatio: number }>) => void;
  onFirstFrame?: (event: NativeSyntheticEvent<{ cameraId: string }>) => void;
};
export type Camera2PreviewHandle = Component<Camera2PreviewProps> & {
  captureAsync(): Promise<Camera2Capture>;
};

export const Camera2Preview = requireNativeView<
  Camera2PreviewProps & RefAttributes<Camera2PreviewHandle>
>('RawPoseCameraDiagnostics');
