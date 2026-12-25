import { describe, expect, it } from 'vitest';
import { audioRanges, parseSplitTimes } from './audio-edit';
import { createVoiceCleanup } from './voice-cleanup';

const sampleRate = 48000;

function rms(samples: Float32Array) {
  return Math.sqrt(samples.reduce((sum, value) => sum + value ** 2, 0) / samples.length);
}

describe('audio timeline edits', () => {
  it('keeps an exact shared boundary for both split files', () => {
    const ranges = audioRanges({ kind: 'split', at: [12.345] }, 40);
    expect(ranges.map(({ start, end }) => [start, end])).toEqual([[0, 12.345], [12.345, 40]]);
  });

  it('splits at several times in timeline order without gaps', () => {
    const ranges = audioRanges({ kind: 'split', at: parseSplitTimes('30, 12.345; 20') }, 40);
    expect(ranges.map(({ start, end }) => [start, end])).toEqual([[0, 12.345], [12.345, 20], [20, 30], [30, 40]]);
    expect(ranges.map(range => range.suffix)).toEqual(['part-1', 'part-2', 'part-3', 'part-4']);
  });

  it('pads part numbers so ten or more files sort in order', () => {
    const suffixes = audioRanges({ kind: 'split', at: [1, 2, 3, 4, 5, 6, 7, 8, 9] }, 10).map(range => range.suffix);
    expect(suffixes[0]).toBe('part-01');
    expect([...suffixes].sort()).toEqual(suffixes);
  });

  it('rejects empty, unreadable, repeated or out-of-range split times', () => {
    for (const text of ['', 'abc', '2, 1:30', '3, 3', '0, 5', '5, 11', '-1']) {
      expect(() => audioRanges({ kind: 'split', at: parseSplitTimes(text) }, 10), text).toThrow();
    }
  });

  it('rejects invalid or too-short selections', () => {
    expect(() => audioRanges({ kind: 'range', start: 0, end: 10.1 }, 10)).toThrow();
    expect(() => audioRanges({ kind: 'range', start: NaN, end: 2 }, 10)).toThrow();
    expect(() => audioRanges({ kind: 'split', at: [9.999] }, 10)).toThrow();
  });
});

describe('voice cleanup', () => {
  it('attenuates a quiet background more than a speech-band signal', () => {
    const input = Float32Array.from({ length: sampleRate * 2 }, (_, i) => {
      const quiet = 0.004 * Math.sin(i * 2 * Math.PI * 190 / sampleRate);
      const speech = i >= sampleRate ? 0.18 * Math.sin(i * 2 * Math.PI * 800 / sampleRate) : 0;
      return quiet + speech;
    });
    const filtered = input.slice();
    createVoiceCleanup(sampleRate, 'noise')(filtered);
    const quiet = (samples: Float32Array) => rms(samples.subarray(12000, sampleRate));
    const speech = (samples: Float32Array) => rms(samples.subarray(60000));
    expect(quiet(filtered)).toBeLessThan(quiet(input) * 0.5);
    expect(speech(filtered)).toBeGreaterThan(speech(input) * 0.8);
  });

  it('retains filter state across chunks and controls peaks in Clean voice', () => {
    const input = Float32Array.from({ length: 8197 }, (_, i) => Math.sin(i / 10));
    const whole = input.slice();
    const chunked = input.slice();
    createVoiceCleanup(sampleRate, 'voice')(whole);
    const clean = createVoiceCleanup(sampleRate, 'voice');
    clean(chunked.subarray(0, 3241));
    clean(chunked.subarray(3241));
    expect(chunked).toEqual(whole);
    expect(chunked.every(value => Math.abs(value) < 0.92)).toBe(true);
  });
});