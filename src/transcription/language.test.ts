import { describe, expect, it } from 'vitest';
import { chooseLanguage, languageName, scoreLanguages } from './language';
import type { LanguageScores } from './language';

async function* windows(...scores: LanguageScores[]) { yield* scores; }

describe('language detection', () => {
  it('compares only language tokens and reads the no-speech probability from the whole vocabulary', () => {
    // Ids 0 and 4 stand for ordinary tokens. Id 0 outscores every language and must not win.
    const logits = [9, 1, 3, 2, -5, 8];
    const { languages, noSpeech } = scoreLanguages(logits, { '<|en|>': 1, '<|es|>': 2, '<|haw|>': 3 }, 5);
    expect(Object.keys(languages)).toEqual(['en', 'es', 'haw']);
    expect(languages.es).toBeCloseTo(0.665, 3);
    expect(languages.en + languages.es + languages.haw).toBeCloseTo(1);
    expect(noSpeech).toBeCloseTo(0.268, 3);
  });

  it('stays finite for large logits', () => {
    const { languages, noSpeech } = scoreLanguages([1000, 990, -1000], { '<|en|>': 1, '<|ur|>': 0 }, 2);
    expect(languages.ur).toBeCloseTo(1);
    expect(noSpeech).toBe(0);
  });

  it('stops at the first speech window with a clear winner', async () => {
    let read = 0;
    async function* counted() {
      for (const es of [0.4, 0.9, 0.1]) {
        read++;
        yield { languages: { en: 1 - es - 0.05, es, fr: 0.05 }, noSpeech: es === 0.4 ? 0.95 : 0.01 };
      }
    }
    expect(await chooseLanguage(counted())).toEqual({ code: 'es', confident: true });
    expect(read).toBe(2);
  });

  it('does not let a music intro choose English', async () => {
    expect(await chooseLanguage(windows(
      { languages: { en: 0.95, ur: 0.05 }, noSpeech: 0.9 },
      { languages: { en: 0.1, ur: 0.9 }, noSpeech: 0.05 },
    ))).toEqual({ code: 'ur', confident: true });
  });

  it('combines unclear windows and marks the result unsure', async () => {
    expect(await chooseLanguage(windows(
      { languages: { en: 0.4, hi: 0.35, ur: 0.25 }, noSpeech: 0 },
      { languages: { en: 0.1, hi: 0.45, ur: 0.45 }, noSpeech: 0 },
    ))).toEqual({ code: 'hi', confident: false });
  });

  it('returns nothing without audible windows', async () => {
    expect(await chooseLanguage(windows())).toBeUndefined();
  });

  it('names Whisper codes, including its nonstandard one for Javanese', () => {
    expect(languageName('es')).toBe('Spanish');
    expect(languageName('jw')).toBe('Javanese');
    expect(languageName('haw')).toBe('Hawaiian');
  });
});
