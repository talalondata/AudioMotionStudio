# Phase 1 implementation plan

A static React application is feasible with no server-side media processing. Cloudflare Pages can serve the shell, but its per-asset limit is 25 MiB. Whisper weights will be fetched separately from a public model repository and cached by the browser. No deployment is authorized.

1. Parse local files through Mediabunny and read their audio track metadata. Batch decoding and mono resampling keep transcription memory independent of recording length.
2. Transfer short PCM windows to a dedicated Transformers.js worker. Prefer WebGPU and restart on WASM if it fails. Offset timestamps into the source timeline.
3. Keep captions in session memory and share one validated cue model between editing, SRT, VTT and rendering.
4. Probe H.264 and AAC encoding before export. Use WebCodecs via Mediabunny to encode one canvas and small audio batches. Write the MP4 into OPFS and release the output on cleanup. Do not accumulate raw frames.
5. Verify with unit tests, local browser tests and diagnostics. A real 30–40-minute recording remains a separate validation gate.

References: https://developers.cloudflare.com/pages/platform/limits/ , https://huggingface.co/docs/transformers.js/main/en/index , https://mediabunny.dev/guide/quick-start
