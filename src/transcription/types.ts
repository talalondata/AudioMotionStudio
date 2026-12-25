import type { Caption } from '../captions/captions';

export type Backend = 'webgpu' | 'wasm';
export type Progress = (fraction: number | null, message: string) => void;
export interface TranscriptionProvider {
  transcribe(file: File, duration: number, language: string, signal: AbortSignal, progress: Progress): Promise<Caption[]>;
}
export type WhisperRequest =
  | { type: 'load'; backend: Backend }
  | { type: 'infer'; samples: Float32Array; language: string };
export type WhisperResponse =
  | { type: 'loaded' }
  | { type: 'progress'; message: string }
  | { type: 'result'; chunks: { timestamp: [number, number | null]; text: string }[] }
  | { type: 'error'; message: string };
