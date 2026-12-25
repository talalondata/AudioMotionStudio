# AudioMotion Studio

Phase 1 is a local-first browser workspace for turning an audio recording into an editable caption file and a video with optional animated scenes. The app uses no accounts, backend, paid inference APIs or subscriptions.

## Run locally

Use Node.js 22.12+ or Node.js 24 and a current desktop Chrome or Edge. From the project folder in PowerShell, use the Windows command launchers. These work when PowerShell blocks npm.ps1.

```powershell
Set-Location C:\Projects\MotionAudioStudio
npm.cmd ci --ignore-scripts
npm.cmd run dev -- --host 127.0.0.1
```

Open http://127.0.0.1:5173. Choose audio, select **Transcribe locally**, and review timing against the audio player. Leave the language field blank to detect the main language on your device, or enter a supported Whisper language name or code. The app shows the detected language and says when it is unsure. Each recording is transcribed in one language. Export SRT or VTT, then generate a video with **Show captions in video** on or off. Download the result before clearing temporary video files.

The first transcription needs access to public model assets. Expect approximately 44 MB of model and tokenizer downloads on WASM or 154 MB on WebGPU, plus the application runtime. The browser may cache assets for later runs. For video export, the browser must offer private file storage, Web Locks and a supported encoding pair. The app prefers H.264/AAC MP4 and can fall back to VP8/Opus WebM. The source file stays unchanged. Video output re-encodes the original track and preserves its timeline relative to its first audio sample.

## Generate video from audio

Import a recording, leave **Visual style** set to **Automatic scenes**, and click **Generate video**. When it finishes, the app sends the video to your browser's download folder and shows its file name. The app rotates through animated mountains, ocean, forest, and abstract scenes with short dissolves. It uses theme words from existing captions when available. **Match speech with local Whisper** can prepare captions before rendering and may download the public speech model on first use. When speech matching is unavailable or a theme is not recognized, the rotation supplies the scenes.

Choose a specific visual style to hold one animated scene, pan across the AI-generated alpine lake, or loop one of the bundled public clips. The public clips include AI-generated swans and natural beach footage. For animated scenes, the preview plays the same drawing used in the export before you generate the video. The recording supplies the audio track for every style. All visual assets are served with the app. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the public clips and their licenses.

## Audio tools

After importing a recording, open **Audio tools**. Export the full recording, enter a start and end to extract a clip, or enter one or more split times in seconds, separated by commas, to create a file for each part. You can also seek in the source player and use its playhead to fill a start or end field or add a split time.

Pick a bitrate from 32 to 96 kbps. Smaller bitrates can save space with a quality trade-off, and a source that is already highly compressed may be smaller than the export. Audio-only exports are mono M4A (AAC) or Ogg (Opus), depending on browser encoding support.

Choose **Reduce background noise** for adaptive noise suppression, or **Clean voice** to also filter rumble and level peaks. Results depend on the recording. Competing speech or noise overlapping the voice can remain. Preview each exported clip, then download it before clearing temporary audio files. The exported audio and the original recording have separate playback controls.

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


