export type Camera2Candidate = {
  id: string;
  public: boolean;
  logical: boolean;
  facing: number | null;
  focalMm: number | null;
  sensorWidthMm: number | null;
  sensorHeightMm: number | null;
};

// Queryable characteristics do not establish that a device can open or capture.
export function camera2Inventory(candidates: readonly Camera2Candidate[], selected?: string) {
  const unique = candidates.filter(
    (candidate, index) => candidates.findIndex((other) => other.id === candidate.id) === index,
  );
  const current = unique.find((candidate) => candidate.id === selected);
  const initial =
    current ??
    unique.find((candidate) => candidate.public && candidate.facing === 1) ??
    unique.find((candidate) => candidate.facing === 1) ??
    unique.find((candidate) => candidate.public) ??
    unique[0];
  return { candidates: unique, selected: initial };
}
