import { describe, expect, it } from 'vitest';
import { serializeCaptions, validCaption } from './captions';

describe('caption exports', () => {
  it('sorts, numbers, and rounds SRT cues across a minute boundary', () => {
    const cues = [{ start: 62, end: 63, text: 'سلام' }, { start: 59.9999, end: 61, text: ' Hello ' }];
    expect(serializeCaptions(cues, 'srt', 65)).toBe('1\n00:01:00,000 --> 00:01:01,000\nHello\n\n2\n00:01:02,000 --> 00:01:03,000\nسلام\n');
    expect(cues[0].text).toBe('سلام');
  });

  it('escapes WebVTT markup and prevents blank cue separators inside a cue', () => {
    expect(serializeCaptions([{ start: 0, end: 1, text: '< hi\n\n-->' }], 'vtt', 1))
      .toBe('WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n&lt; hi\n--&gt;\n');
  });

  it('rejects non-finite, out-of-range, zero-length and empty cues', () => {
    for (const cue of [
      { start: NaN, end: 1, text: 'a' }, { start: 0, end: 2, text: 'a' },
      { start: 0, end: 0.0001, text: 'a' }, { start: 0, end: 1, text: ' ' },
    ]) {
      expect(validCaption(cue, 1)).toBe(false);
      expect(() => serializeCaptions([cue], 'srt', 1)).toThrow();
    }
  });
});
