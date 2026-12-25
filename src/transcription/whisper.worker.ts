import runtimeModule from '../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs?url';
import runtimeBinary from '../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import { env, pipeline, Tensor } from '@huggingface/transformers';
import type { AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import { scoreLanguages } from './language';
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

// Transformers.js has no Whisper language detection and falls back to English, so run the one decoder step it needs.
async function detectLanguage({ model, processor }: AutomaticSpeechRecognitionPipeline, samples: Float32Array) {
  const config = model.generation_config as unknown as {
    decoder_start_token_id: number; no_timestamps_token_id: number; lang_to_id: Record<string, number>;
  };
  const { input_features } = await processor(samples);
  const output: Record<string, unknown> = await model({
    input_features,
    decoder_input_ids: new Tensor('int64', BigInt64Array.of(BigInt(config.decoder_start_token_id)), [1, 1]),
  });
  try {
    // Whisper vocabularies place the no-speech token directly before <|notimestamps|>.
    return scoreLanguages((output.logits as Tensor).data as Float32Array, config.lang_to_id, config.no_timestamps_token_id - 1);
  } finally {
    // The cache tensors can live in GPU memory.
    for (const value of Object.values(output)) if (value instanceof Tensor) value.dispose();
  }
}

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
    } else if (!transcriber) {
      throw new Error('Whisper has not loaded.');
    } else if (data.type === 'detect') {
      send({ type: 'detected', scores: await detectLanguage(transcriber, data.samples) });
    } else {
      if (!data.language) throw new Error('Whisper needs a speech language.');
      const result = await transcriber(data.samples, {
        return_timestamps: true, task: 'transcribe', language: data.language,
      });
      const output = Array.isArray(result) ? result[0] : result;
      send({ type: 'result', chunks: output.chunks ?? [] });
    }
  } catch (error) {
    send({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};



