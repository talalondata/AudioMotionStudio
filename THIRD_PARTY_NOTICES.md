# Third-party notices

- React and React DOM use MIT. Vite, its React plugin, Vitest and ESLint use MIT. TypeScript and Playwright use Apache-2.0. typescript-eslint packages are MIT. See the installed package LICENSE files and the pinned dependency tree.
- [Transformers.js](https://github.com/huggingface/transformers.js/blob/main/LICENSE) uses Apache-2.0. Its [ONNX Runtime](https://github.com/microsoft/onnxruntime/blob/main/LICENSE) dependency uses MIT.
- [Mediabunny](https://github.com/Vanilagy/mediabunny/blob/main/LICENSE) uses MPL-2.0. It is used unmodified. When distributing a build, retain notices and make the corresponding covered source available. The package and upstream tagged source are the corresponding source for the Mediabunny code.
- [Xenova/whisper-tiny](https://huggingface.co/Xenova/whisper-tiny/tree/5332fcc35e32a33b86612b9a57a89be7906102b1) declares Apache-2.0, as does the [OpenAI Whisper tiny Hugging Face model card](https://huggingface.co/openai/whisper-tiny). The original [OpenAI Whisper repository](https://github.com/openai/whisper/blob/main/LICENSE) publishes an MIT license. The app fetches its pinned conversion at runtime and does not redistribute weights in the build.
- H.264/AAC encoding uses the browser's own implementation. A software dependency license does not establish codec patent or distribution rights. Review those separately for public distribution and the jurisdictions and use cases involved.

The locked browser stack uses Transformers.js 3.8.1, ONNX Runtime Web 1.22.0-dev.20250409-89f8206ba4, Mediabunny 1.66.5, and React 19.3.1. ORT's same-origin WebAssembly asset is shipped with the page. The Node dependency tree also includes Sharp and platform-specific binaries that are not bundled for the browser. The installed Windows Sharp package declares Apache-2.0 AND LGPL-3.0-or-later. Refer to package-lock.json and installed notices for the rest of the platform-specific tree.

## Bundled visual assets

- `cloudy-beach.webm` uses the 480p Wikimedia Commons transcode of *Cloudy Beach* by Dgao0204, CC0 1.0. [Source and license](https://commons.wikimedia.org/wiki/File:Cloudy_Beach.webm)
- `late-afternoon-swans.webm` uses *Late Afternoon Swans (CogVideoX)* by VulcanSphere, CC0 1.0. [Source and license](https://commons.wikimedia.org/wiki/File:Late_Afternoon_Swans_(CogVideoX).webm)
- `ai-alpine-lake.jpg` was created for this project using the built-in ImageGen tool and converted to JPEG for bundling. The app animates the still with pan and zoom.

ImageGen prompt

> photorealistic-natural. Generate one original landscape-oriented wide cinematic still for a silent narration video background: a glacial alpine lake beneath layered mountain ridges at blue-hour dawn, pale pink light along the ridgeline, mist over dark evergreens, restrained natural palette, fine believable photographic texture. Keep broad foreground/lower space visually quiet for optional subtitle overlays, and leave room for a gentle 16:9 crop, pan, and zoom. One uninterrupted edge-to-edge scene. No people, buildings, words, symbols, brands, watermark, borders, split panels, or typography.
