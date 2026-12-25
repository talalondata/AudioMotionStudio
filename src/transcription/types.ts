import type { Caption } from '../captions/captions';
import type { DetectedLanguage, LanguageScores } from './language';

export type Backend = 'webgpu' | 'wasm';
export type Progress = (fraction: number | null, message: string) => void;
export interface Transcription {
  cues: Caption[];
  /** Set only when the language was detected rather than supplied. */
  detected?: DetectedLanguage;
}
export interface TranscriptionProvider {
  /** An empty language means detect it from the recording. */
  transcribe(file: File, duration: number, language: string, signal: AbortSignal, progress: Progress): Promise<Transcription>;
}
export type WhisperRequest =
  | { type: 'load'; backend: Backend }
  | { type: 'detect'; samples: Float32Array }
  | { type: 'infer'; samples: Float32Array; language: string };
export type WhisperResponse =
  | { type: 'loaded' }
  | { type: 'progress'; message: string }
  | { type: 'detected'; scores: LanguageScores }
  | { type: 'result'; chunks: { timestamp: [number, number | null]; text: string }[] }
  | { type: 'error'; message: string };
