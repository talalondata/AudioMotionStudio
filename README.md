# AudioMotion Studio

Phase 1 is a local-first browser workspace for turning an audio recording into an editable caption file and a static-background video. The app uses no accounts, backend, paid inference APIs or subscriptions.

## Run locally

Use Node.js 22.12+ or Node.js 24 and a current desktop Chrome or Edge. From the project folder in PowerShell, use the Windows command launchers. These work when PowerShell blocks npm.ps1.

```powershell
Set-Location C:\Projects\MotionAudioStudio
npm.cmd ci --ignore-scripts
npm.cmd run dev -- --host 127.0.0.1
```

Open http://127.0.0.1:5173. Choose audio, select **Transcribe locally**, and review timing against the audio player. Leave the language field blank for detection, or enter a supported Whisper language name or code. Export SRT or VTT, then generate a video with **Show captions in video** on or off. Download the result before clearing temporary video files.

The first transcription needs access to public model assets. Expect approximately 44 MB of model and tokenizer downloads on WASM or 154 MB on WebGPU, plus the application runtime. The browser may cache assets for later runs. For video export, the browser must offer private file storage, Web Locks and a supported encoding pair. The app prefers H.264/AAC MP4 and can fall back to VP8/Opus WebM. The source file stays unchanged. Video output re-encodes the original track and preserves its timeline relative to its first audio sample.

## Verify locally

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:browser
```

Use the installed Microsoft Edge instead of downloading Playwright Chromium by running `$env:STUDIO_BROWSER_CHANNEL = 'msedge'` before `npm.cmd run test:browser`. Production preview is available with `npm.cmd run preview -- --host 127.0.0.1`.

The optional real-model browser test uses a short English WAV specified by `STUDIO_SPEECH_FIXTURE`. It needs network access on a cold cache and explicitly exercises WASM. See [TEST_PLAN.md](TEST_PLAN.md) for the verification matrix. The 30–40-minute workflow is designed for incremental processing and still requires validation with a real recording.

## Documentation

[Implementation plan](IMPLEMENTATION_PLAN.md) · [Architecture](ARCHITECTURE.md) · [Roadmap](ROADMAP.md) · [Privacy](PRIVACY.md) · [Test plan](TEST_PLAN.md) · [Licenses](THIRD_PARTY_NOTICES.md)


