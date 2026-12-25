# Phase 1 test plan

## Automated

- Unit tests cover caption timing, rounding, validation, Unicode and WebVTT escaping.
- Browser tests use a generated WAV to check invalid-file handling, metadata, caption editing and SRT/VTT downloads. A network route blocks external requests during these tests.
- Browser rendering tests generate with and without burned captions, sample the rendered frames, verify browser playback duration, download the artifact, clear private storage and retry after cancellation.
- Set `STUDIO_SPEECH_FIXTURE` to a short English WAV to exercise real Whisper instead of skipping the model test. For a fixture in another language, set `STUDIO_SPEECH_EXPECTED_LANGUAGE` to its English name, such as Spanish, to leave the language field blank and check detection. The test forces WASM by default and checks the selected inference backend, source bytes and outbound requests. Set STUDIO_SPEECH_BACKEND to webgpu to require WebGPU on a compatible system. STUDIO_MODEL_ASSET_CACHE can point to a directory containing the pinned model's exact asset tree for an inference-only test.

## Manual acceptance

1. Import a real 30?40-minute recording with known reference points near the start, middle and end. Preserve and compare the source SHA-256 before and after. Log format, size, hardware, browser and selected backend.
2. Transcribe on WebGPU and WASM. Record first-run download time, warm-cache time, elapsed inference, browser process memory and GPU usage. Check segment boundaries, multilingual passages and timing errors against the reference.
3. Export both video variants and inspect audio, video and timing at the start, middle and end in the browser and an independent player such as VLC. Verify SRT and VTT against the source. Record output size and OPFS usage before export, after export and after cleanup.
4. Cancel while downloading, inferring and encoding. Retry and test constrained storage, missing WebGPU and missing H.264/AAC. Inspect scratch storage after errors and after a tab crash.
5. Capture the cold-cache request log and compare with a warm-cache run. Confirm media and captions are absent from request bodies, URLs and headers.

A synthetic test signal and a short speech clip cannot establish long-recording acceptance.


## Verification results

Ran on Windows with Node.js 24.16.0 and Microsoft Edge 158.0.4370.45.

| Check | Result |
| --- | --- |
| npm run typecheck | Passed |
| npm run lint | Passed |
| npm test | 3 passed |
| npm run build | Passed. Vite reported its standard warning for JS chunks above 500 kB. The largest emitted asset was the 21,596,019-byte ONNX runtime, under the Pages 25 MiB limit. |
| npm run test:browser | 7 passed with the short speech fixture and pinned model assets served from the local test cache. |
| Cold-cache public model download plus WASM | Passed on 8.31 seconds of English speech from the Vosk example WAV. The job took 84.72 seconds and produced one timed caption. The source bytes matched before and after. Observed external model requests were GET requests without request bodies. An earlier network-enabled attempt timed out at 81% of the decoder asset before the larger test timeout was used. |

The Edge tests confirmed H.264/AAC MP4 playback with and without burned captions, a decoded audio track, VP8/Opus WebM fallback, SRT/VTT exports, cancellation during video and model setup, and private output removal. The WASM run from the local cache took 11.81 seconds and reported a 7.6 MiB sampled page JS heap peak. That figure excludes total browser process and GPU/codec memory.

A separate WebGPU test on the Intel Gen 9 adapter processed the same fixture in 25.40 seconds with assets served from the local test cache. It produced two timed captions and completed without WASM fallback. Job timings include model initialization and asset loading.

A real 30–40-minute recording, independent desktop player playback, and speech accuracy across languages remain unverified.

