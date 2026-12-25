import { validCaption } from '../captions/captions';
import { speechRate, speechWindows } from '../media/audio';
import { hasWebGpuAdapter } from '../media/compatibility';
import { chooseLanguage } from './language';
import type { Caption } from '../captions/captions';
import type { Backend, Progress, Transcription, TranscriptionProvider, WhisperRequest, WhisperResponse } from './types';

function exchange(
  worker: Worker, request: WhisperRequest, signal: AbortSignal, progress: Progress, transfer: Transferable[] = [],
) {
  return new Promise<WhisperResponse>((resolve, reject) => {
    signal.throwIfAborted();
    const cleanup = () => {
      signal.removeEventListener('abort', abort);
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
    };
    const fail = (error: unknown) => {
      cleanup();
      reject(error);
    };
    const abort = () => fail(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = event => fail(new Error(event.message || 'The transcription worker stopped.'));
    worker.onmessageerror = () => fail(new Error('The transcription worker returned unreadable data.'));
    worker.onmessage = ({ data }: MessageEvent<WhisperResponse>) => {
      if (data.type === 'progress') {
        progress(null, data.message);
      } else if (data.type === 'error') {
        fail(new Error(data.message));
      } else {
        cleanup();
        resolve(data);
      }
    };
    try {
      worker.postMessage(request, transfer);
    } catch (error) {
      fail(error);
    }
  });
}

// Silence windows need no model call.
const audible = (samples: Float32Array) => samples.some(sample => Math.abs(sample) > 0.0001);

async function* languageScores(worker: Worker, file: File, signal: AbortSignal, progress: Progress) {
  for await (const { samples } of speechWindows(file, signal)) {
    if (!audible(samples)) continue;
    progress(null, 'Detecting speech language');
    const response = await exchange(worker, { type: 'detect', samples }, signal, progress, [samples.buffer]);
    if (response.type !== 'detected') throw new Error('Expected a language detection result.');
    yield response.scores;
  }
}

async function run(
  file: File, duration: number, requested: string, backend: Backend, signal: AbortSignal, progress: Progress,
): Promise<Transcription> {
  signal.throwIfAborted();
  const worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' });
  const terminate = () => worker.terminate();
  signal.addEventListener('abort', terminate, { once: true });
  try {
    await exchange(worker, { type: 'load', backend }, signal, progress);
    const cues: Caption[] = [];
    const detected = requested ? undefined : await chooseLanguage(languageScores(worker, file, signal, progress));
    const language = requested || detected?.code;
    if (!language) return { cues };
    for await (const { samples, offset, keepFrom, keepTo } of speechWindows(file, signal)) {
      const end = offset + samples.length / speechRate;
      progress(offset / duration, `Transcribing with ${backend === 'webgpu' ? 'WebGPU' : 'WASM'}`);
      if (!audible(samples)) continue;
      const response = await exchange(worker, { type: 'infer', samples, language }, signal, progress, [samples.buffer]);
      if (response.type !== 'result') throw new Error('Expected a transcription result.');
      for (const { timestamp, text } of response.chunks) {
        const start = Math.max(0, offset + timestamp[0]);
        const stop = Math.min(duration, end, timestamp[1] === null ? end : offset + timestamp[1]);
        const midpoint = (start + stop) / 2;
        const cue = { start, end: stop, text: text.trim() };
        if (midpoint >= keepFrom && midpoint < keepTo && validCaption(cue, duration)) cues.push(cue);
      }
    }
    return { cues: cues.sort((a, b) => a.start - b.start), detected };
  } finally {
    signal.removeEventListener('abort', terminate);
    terminate();
  }
}

export const whisperProvider: TranscriptionProvider = {
  async transcribe(file, duration, language, signal, progress) {
    if (await hasWebGpuAdapter()) {
      try {
        return await run(file, duration, language, 'webgpu', signal, progress);
      } catch {
        signal.throwIfAborted();
        progress(null, 'WebGPU failed. Restarting with WASM.');
      }
    }
    return run(file, duration, language, 'wasm', signal, progress);
  },
};



