/** What Whisper heard in one audio window, before any text is generated. */
export interface LanguageScores {
  /** Probability per Whisper language code, summing to 1. */
  languages: Record<string, number>;
  /** Probability that the window holds no speech. */
  noSpeech: number;
}
export interface DetectedLanguage { code: string; confident: boolean }

// Whisper's own reference decoder uses the same cut-off for silence and music.
const noSpeechLimit = 0.6;
const confidentShare = 0.5;
const maxUncertainWindows = 5;

/**
 * Reads the decoder logits that follow <|startoftranscript|>, the position where Whisper predicts the language.
 * @param languageIds Maps tokens such as <|es|> to vocabulary ids.
 */
export function scoreLanguages(
  logits: ArrayLike<number>, languageIds: Record<string, number>, noSpeechId: number,
): LanguageScores {
  let peak = -Infinity;
  for (let id = 0; id < logits.length; id++) peak = Math.max(peak, logits[id]);
  let total = 0;
  for (let id = 0; id < logits.length; id++) total += Math.exp(logits[id] - peak);
  const entries = Object.entries(languageIds).map(([token, id]) => [token.slice(2, -2), logits[id]] as const);
  const languagePeak = Math.max(...entries.map(([, logit]) => logit));
  const weights = entries.map(([code, logit]) => [code, Math.exp(logit - languagePeak)] as const);
  const languageTotal = weights.reduce((sum, [, weight]) => sum + weight, 0);
  return {
    languages: Object.fromEntries(weights.map(([code, weight]) => [code, weight / languageTotal])),
    noSpeech: Math.exp(logits[noSpeechId] - peak) / total,
  };
}

function strongest(scores: Record<string, number>) {
  return Object.entries(scores).reduce((best, entry) => entry[1] > best[1] ? entry : best);
}

/**
 * Picks one language for a recording. The first speech window with a clear winner decides.
 * Otherwise the windows are combined, weighted by how likely they are to hold speech, and the result is marked unsure.
 * Returns undefined when there are no windows.
 */
export async function chooseLanguage(windows: AsyncIterable<LanguageScores>): Promise<DetectedLanguage | undefined> {
  const totals: Record<string, number> = {};
  let uncertain = 0;
  for await (const { languages, noSpeech } of windows) {
    if (noSpeech < noSpeechLimit) {
      const [code, share] = strongest(languages);
      if (share >= confidentShare) return { code, confident: true };
      uncertain++;
    }
    for (const [code, share] of Object.entries(languages)) totals[code] = (totals[code] ?? 0) + share * (1 - noSpeech);
    if (uncertain === maxUncertainWindows) break;
  }
  return Object.keys(totals).length ? { code: strongest(totals)[0], confident: false } : undefined;
}

export function languageName(code: string) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}
