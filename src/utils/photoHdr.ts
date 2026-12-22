export interface AndroidHdrModes {
  sceneHdr: boolean | null;
  extensionHdr: boolean | null;
  jpegR: boolean | null;
}

export function photoHdrStatus(
  outputSupported: boolean,
  requested: boolean,
  negotiated: boolean | null,
  android: boolean,
  advertised?: AndroidHdrModes,
) {
  if (outputSupported) {
    return {
      label: android ? 'Ultra HDR' : 'Photo HDR',
      status: !requested
        ? 'Off'
        : negotiated === null
          ? 'Applying…'
          : negotiated
            ? 'Configured'
            : 'Inactive',
      canToggle: true,
    };
  }
  const modes = [];
  if (advertised?.sceneHdr) modes.push('Scene HDR');
  if (advertised?.extensionHdr) modes.push('HDR extension');
  if (advertised?.jpegR) modes.push('JPEG_R');
  return {
    label: modes.length ? modes.join(' / ') : 'HDR',
    status: modes.length ? 'Unavailable in app' : 'N/A',
    canToggle: false,
  };
}
