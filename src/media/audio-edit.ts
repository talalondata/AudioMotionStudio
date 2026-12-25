export type AudioSelection =
  | { kind: 'full' }
  | { kind: 'range'; start: number; end: number }
  | { kind: 'split'; at: number };

export interface AudioRange {
  start: number;
  end: number;
  label: string;
  suffix: string;
}

const minimumClipSeconds = 0.02;

export function audioRanges(selection: AudioSelection, duration: number): AudioRange[] {
  if (selection.kind === 'full') {
    return [{ start: 0, end: duration, label: 'Full recording', suffix: 'audio' }];
  }
  if (selection.kind === 'split') {
    const { at } = selection;
    if (!Number.isFinite(at) || at < minimumClipSeconds || at > duration - minimumClipSeconds) {
      throw new Error('Choose a split point with at least 0.02 seconds on either side.');
    }
    return [
      { start: 0, end: at, label: 'Part 1', suffix: 'part-1' },
      { start: at, end: duration, label: 'Part 2', suffix: 'part-2' },
    ];
  }
  const { start, end } = selection;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > duration
    || end < start + minimumClipSeconds) {
    throw new Error('Choose a start and end within the recording, at least 0.02 seconds apart.');
  }
  return [{ start, end, label: 'Selected range', suffix: 'clip' }];
}