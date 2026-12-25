# Privacy

AudioMotion Studio reads the source file selected by the user. Audio decoding, waveform conversion, inference, caption editing and video encoding occur inside the browser. The processing code has no upload path for original media, audio samples, caption text or generated video. The site has no analytics or application backend.

On first transcription, the browser can fetch public Whisper configuration, tokenizer and model weights from Hugging Face and its asset hosts. The application serves its ONNX runtime assets from its own origin. These requests reveal ordinary connection metadata such as IP address, browser and requested asset. They have no audio or caption payload. Asset caches belong to the browser and can be evicted or cleared by the user.

Captions and source references live in the active tab. A finished render remains in browser private storage while the preview is available. Clear temporary video files to release the preview and remove the private copy. Cancellation and render failure clean up partial output. The next render or explicit clear can remove abandoned video files after interruption. Site-data settings can clear the model cache as well. Exported downloads remain wherever the browser saved them.

A fresh cache can require internet access for transcription. Local video rendering and manual caption work require only the loaded application. Phase 1 has no cloud processing controls or media upload endpoints.

## Video visuals

Automatic scenes use the audio level and available captions inside the browser. The optional Whisper match uses the same on-device transcription flow. Bundled AI imagery and CC0 footage come from the app's own origin. Shared source links open the original public catalog pages when selected.
