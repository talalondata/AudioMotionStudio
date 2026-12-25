import runtimeModule from '../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs?url';
import runtimeBinary from '../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import { env, pipeline } from '@huggingface/transformers';
import type { AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import type { WhisperRequest, WhisperResponse } from './types';

const worker = self as unknown as DedicatedWorkerGlobalScope;
const send = (message: WhisperResponse) => worker.postMessage(message);
env.allowLocalModels = false;
env.useBrowserCache = true;
if (env.backends.onnx.wasm) {
  env.backends.onnx.wasm.numThreads = 1;
  env.backends.onnx.wasm.wasmPaths = {
    mjs: new URL(runtimeModule, worker.location.href).href,
    wasm: new URL(runtimeBinary, worker.location.href).href,
  };
}

let transcriber: AutomaticSpeechRecognitionPipeline | undefined;
worker.onmessage = async ({ data }: MessageEvent<WhisperRequest>) => {
  try {
    if (data.type === 'load') {
      transcriber = await pipeline<'automatic-speech-recognition'>('automatic-speech-recognition', 'Xenova/whisper-tiny', {
        device: data.backend,
        revision: '5332fcc35e32a33b86612b9a57a89be7906102b1',
        dtype: data.backend === 'webgpu' ? 'fp32' : 'q8',
        progress_callback: event => {
          if (event.status === 'progress') send({ type: 'progress', message: `Preparing ${event.file} (${Math.round(event.progress)}%)` });
        },
      });
      send({ type: 'loaded' });
    } else {
      if (!transcriber) throw new Error('Whisper has not loaded.');
      const result = await transcriber(data.samples, {
        return_timestamps: true, task: 'transcribe',
        ...(data.language ? { language: data.language } : {}),
      });
      const output = Array.isArray(result) ? result[0] : result;
      send({ type: 'result', chunks: output.chunks ?? [] });
    }
  } catch (error) {
    send({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};



