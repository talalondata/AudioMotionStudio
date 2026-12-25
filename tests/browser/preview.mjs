import { createReadStream, statSync } from 'node:fs';
import { join } from 'node:path';
import { preview } from 'vite';

const cache = process.env.STUDIO_MODEL_ASSET_CACHE;
const prefix = '/__studio-test-assets/Xenova/whisper-tiny/resolve/5332fcc35e32a33b86612b9a57a89be7906102b1/';
const assets = new Set([
  'config.json', 'tokenizer.json', 'tokenizer_config.json', 'preprocessor_config.json', 'generation_config.json',
  'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx',
  'onnx/encoder_model.onnx', 'onnx/decoder_model_merged.onnx',
]);

const testAssets = {
  name: 'studio-test-model-assets',
  configurePreviewServer(server) {
    server.middlewares.use((request, response, next) => {
      if (!cache || request.method !== 'GET' || !request.url?.startsWith(prefix)) return next();
      const asset = request.url.slice(prefix.length);
      if (assets.has(asset)) {
        const path = join(cache, asset);
        const stat = statSync(path, { throwIfNoEntry: false });
        if (stat?.isFile()) {
          response.setHeader('Content-Length', stat.size);
          response.setHeader('Content-Type', asset.endsWith('.json') ? 'application/json' : 'application/octet-stream');
          const stream = createReadStream(path);
          response.on('close', () => stream.destroy());
          stream.on('error', error => response.destroy(error));
          return stream.pipe(response);
        }
      }
      response.statusCode = 404;
      response.end('Test model asset unavailable');
    });
  },
};

await preview({
  plugins: [testAssets],
  preview: { host: '127.0.0.1', port: Number(process.env.STUDIO_TEST_PORT || 4173), strictPort: true },
});

