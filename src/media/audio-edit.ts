export type AudioSelection =
  | { kind: 'full' }
  | { kind: 'range'; start: number; end: number }
  | { kind: 'split'; at: readonly number[] };

export interface AudioRange {
  start: number;
  end: number;
  label: string;
  suffix: string;
}

const minimumClipSeconds = 0.02;

/** Read split times in seconds, separated by commas, semicolons or spaces. Unreadable entries become NaN. */
export function parseSplitTimes(text: string): number[] {
  return text.split(/[\s,;]+/).filter(Boolean).map(Number);
}

export function audioRanges(selection: AudioSelection, duration: number): AudioRange[] {
  if (selection.kind === 'full') {
    return [{ start: 0, end: duration, label: 'Full recording', suffix: 'audio' }];
  }
  if (selection.kind === 'split') {
    if (!selection.at.length) throw new Error('Enter at least one split time.');
    if (!selection.at.every(Number.isFinite)) throw new Error('Enter split times as numbers of seconds, separated by commas.');
    const edges = [0, ...[...selection.at].sort((a, b) => a - b), duration];
    if (edges.slice(1).some((edge, index) => edge < edges[index] + minimumClipSeconds)) {
      throw new Error('Choose split times within the recording, with at least 0.02 seconds in every part.');
    }
    const digits = String(edges.length - 1).length;
    return edges.slice(1).map((end, index) => ({
      start: edges[index], end, label: `Part ${index + 1}`,
      // Pad the number so that the downloaded files sort in playback order.
      suffix: `part-${String(index + 1).padStart(digits, '0')}`,
    }));
  }
  const { start, end } = selection;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > duration
    || end < start + minimumClipSeconds) {
    throw new Error('Choose a start and end within the recording, at least 0.02 seconds apart.');
  }
  return [{ start, end, label: 'Selected range', suffix: 'clip' }];
}