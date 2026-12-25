# Architecture

## Local processing pipeline

React owns one import session. Mediabunny probes container bytes and track decoding rather than trusting filename suffixes. Input handles are opened on demand, disposed when work completes, and never opened for writing. Source playback and video previews use object URLs.

For transcription, Mediabunny yields small decoded audio buffers. The audio adapter downmixes and resamples to mono 16 kHz and emits overlapping 24-second windows. Transfers move the PCM buffer to the worker. Whisper emits segment timestamps, which are mapped to the source timeline. Overlap ownership uses the segment midpoint. This can leave duplicate or clipped phrases near boundaries if adjacent windows segment speech differently. The caption editor shares one timestamp schema with both serializers and the renderer.

A Transformers.js worker loads pinned multilingual Whisper tiny. The provider tries WebGPU with full-precision weights and retries the transcription on single-threaded WASM with quantized weights when WebGPU fails. One window is in flight. Cancellation terminates the worker immediately. The decoder checks the same cancellation signal between batches. Audio decode and window preparation use the main browser context. The worker owns inference.

Transformers.js 3.8.1 does not detect the language for Whisper and falls back to English. When no language is entered, the worker runs one decoder step per window and compares the language tokens. The first speech window with a clear winner sets the language for the whole recording. After five unclear speech windows, the combined scores decide and the interface marks the result as unsure. The worker refuses to transcribe without a language. Detection uses the model already loaded for transcription.

## Incremental video decision

Direct WebCodecs provides decoder and encoder primitives. It leaves container parsing, track interleaving, seeking, sample timing and muxing to the app. Mediabunny provides those pieces, exposes codec capability probes and integrates with native WebCodecs. Phase 1 uses Mediabunny for both paths and keeps canvas drawing independent of the container.

Rendering interleaves decoded source audio and frames from one reusable 960 × 540 canvas at 12 frames per second. Encoder submissions are awaited. MP4 stores its sample tables at the end and writes the media body incrementally to a seekable OPFS stream. This avoids in-memory fast-start buffering and yields a conventional downloadable MP4. VP8/Opus WebM is the compatibility fallback. The video raster is bounded. Container indexing, model buffers, browser queues and internal codec buffers still contribute to memory. Caption transitions are sampled at the frame interval.

Video jobs check cancellation between sample and frame submissions. In-flight codec or storage calls can take time to settle. On failure the output is cancelled and scratch files removed. An exclusive Web Lock covers the render and preview lifecycle so another tab cannot delete a live export. Clearing the preview releases its object URL and deletes private output. The next render or explicit clear reclaims files left by a crashed tab.

## Diagnostics and limits

Diagnostics show elapsed wall time and a sampled JS heap peak where the browser exposes it. The heap value excludes GPU/codec memory and is not attributable to the operation alone. Compare browser process memory and GPU memory separately for long recordings. Storage estimates include the origin's quota and usage and cannot guarantee a write will succeed. Decoder and encoder support is checked for the actual imported track. In-memory model sizes and inference time depend on the device. The linear resampler is a Phase 1 implementation and has limited anti-aliasing. Whisper tiny favors footprint and may need substantial correction in noisy or multilingual material. Timestamp alignment is segment-level.

## Extension points and hosting

The transcription provider takes the local source, job signal and progress callback. Other local engines can implement this interface. Audio decoding and rendering are separate from UI and transcription. Future enhancement can sit between decoding and consumers, and future scene logic can supply a different painter. The tests exercise the Phase 1 provider and rendering contracts only.

The build is a static site. Cloudflare Pages can serve the shell subject to its 25 MiB per-asset limit. Large weights are fetched from the public Hugging Face model repository, outside the Pages bundle. The Cloudflare header file restricts resource origins and disables embedded framing and hardware permissions unrelated to this phase. There are no Functions, R2 buckets, paid providers, or deployment instructions that run automatically.

Sources: [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/), [Mediabunny stream output](https://mediabunny.dev/guide/writing-media-files), [Mediabunny codec probes](https://mediabunny.dev/guide/supported-formats-and-codecs), [Transformers.js](https://huggingface.co/docs/transformers.js/main/en/index).

At the default settings, one RGBA frame is about 2 MiB and a full 24-second mono Float32 window is about 1.5 MiB. A 40-minute render at the requested combined bitrate would be about 294 MiB plus container overhead. Actual output depends on the encoders. These are design estimates, with long-run browser memory and throughput still to be measured.
