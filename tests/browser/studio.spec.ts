import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

function tone(seconds: number) {
  const sampleRate = 48000;
  const count = seconds * sampleRate;
  const wav = Buffer.alloc(44 + 2 * count);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) wav.writeInt16LE(Math.round(2500 * Math.sin(i * 440 * 2 * Math.PI / sampleRate)), 44 + i * 2);
  return { name: 'tone.wav', mimeType: 'audio/wav', buffer: wav };
}

test('imports a WAV, validates contents, edits timed captions and downloads SRT and VTT offline', async ({ page, context }) => {
  const remote: string[] = [];
  await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), route => {
    remote.push(route.request().url());
    return route.abort();
  });
  await page.goto('/');
  const input = page.getByLabel('Choose audio file');
  await input.setInputFiles({ name: 'bad.wav', mimeType: 'audio/wav', buffer: Buffer.from('bad') });
  await expect(page.getByRole('alert')).toBeVisible();
  await input.setInputFiles(tone(2));
  await expect(page.getByText('tone.wav')).toBeVisible();
  await expect(page.getByText(/0:02.*48,000 Hz/)).toBeVisible();
  await page.getByRole('button', { name: 'Add caption' }).click();
  await page.getByLabel('Caption 1 text').fill('Hello world');
  for (const format of ['srt', 'vtt']) {
    const downloaded = page.waitForEvent('download');
    await page.getByRole('button', { name: format }).click();
    const file = await downloaded;
    expect(file.suggestedFilename()).toBe(`tone.${format}`);
    expect(await readFile(await file.path(), 'utf8')).toContain('Hello world');
  }
  expect(remote).toEqual([]);
});

test('renders playable video with and without visible captions, then clears private files', async ({ page, context }) => {
  const remote: string[] = [];
  await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), route => {
    remote.push(route.request().url());
    return route.abort();
  });
  await page.goto('/');
  await page.getByLabel('Choose audio file').setInputFiles(tone(2));
  await expect(page.getByRole('button', { name: 'Generate video' })).toBeEnabled();
  await page.getByRole('button', { name: 'Add caption' }).click();
  await page.getByLabel('Visual style').selectOption('static');
  await page.getByLabel('Caption 1 text').fill('A visible test caption');
  await page.getByLabel('Start (s)', { exact: true }).fill('0.5');
  await page.getByLabel('End (s)', { exact: true }).fill('1.5');

  const sampleFrame = async () => {
    await page.getByRole('button', { name: 'Generate video' }).click();
    await expect(page.getByRole('button', { name: /Download (MP4|WEBM)/ })).toBeVisible({ timeout: 20000 });
    const video = page.locator('video');
    await expect.poll(() => video.evaluate(element => (element as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2);
    return video.evaluate(async node => {
      const element = node as HTMLVideoElement;
      const canvas = document.createElement('canvas');
      canvas.width = element.videoWidth;
      canvas.height = element.videoHeight;
      const ctx = canvas.getContext('2d')!;
      async function brightPixelsAt(time: number) {
        const sought = new Promise<void>(resolve => element.addEventListener('seeked', () => resolve(), { once: true }));
        element.currentTime = time;
        await sought;
        ctx.drawImage(element, 0, 0);
        const pixels = ctx.getImageData(100, 430, 760, 100).data;
        let bright = 0;
        for (let index = 0; index < pixels.length; index += 4) if (pixels[index] > 175 && pixels[index + 1] > 175) bright++;
        return bright;
      }
      const tracks = (element as HTMLVideoElement & { captureStream(): MediaStream }).captureStream();
      return {
        duration: element.duration,
        before: await brightPixelsAt(0.25),
        during: await brightPixelsAt(1),
        after: await brightPixelsAt(1.75),
        audioTracks: tracks.getAudioTracks().length,
      };
    });
  };
  const withCaptions = await sampleFrame();
  expect(withCaptions.duration).toBeCloseTo(2, 1);
  expect(withCaptions.audioTracks).toBe(1);
  expect(withCaptions.before).toBe(0);
  expect(withCaptions.during).toBeGreaterThan(20);
  expect(withCaptions.after).toBe(0);
  await page.getByLabel('Show captions in video').uncheck();
  expect((await sampleFrame()).during).toBe(0);

  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download (MP4|WEBM)/ }).click();
  const file = await downloaded;
  const bytes = await readFile(await file.path());
  expect(bytes.length).toBeGreaterThan(1000);
  if (file.suggestedFilename().endsWith('.mp4')) {
    expect(bytes.subarray(4, 8).toString()).toBe('ftyp');
  } else {
    expect(bytes.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
  }
  console.log('Verified browser playback and container signature:', file.suggestedFilename());

  await page.getByRole('button', { name: 'Clear temporary video files' }).click();
  await expect(page.getByRole('status')).toHaveText('Temporary video files cleared');
  await expect(page.locator('video')).toHaveCount(0);
  expect(await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle('audiomotion-render-v1');
    const entries = dir as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };
    for await (const name of entries.keys()) return name;
    return null;
  })).toBeNull();
  expect(remote).toEqual([]);
});

test('cancels a video job and allows a new export', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose audio file').setInputFiles(tone(60));
  await page.getByRole('button', { name: 'Generate video' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('status')).toHaveText('Cancelled');
  await expect(page.locator('video')).toHaveCount(0);
  await page.getByLabel('Choose audio file').setInputFiles(tone(1));
  await page.getByRole('button', { name: 'Generate video' }).click();
  await expect(page.getByRole('button', { name: /Download (MP4|WEBM)/ })).toBeVisible();
});

test('detects the language when none is entered and never transcribes without one', async ({ page, context }) => {
  await context.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  // Stands in for the model: hears Spanish, and captions each window with the requests it received.
  await context.route('**/assets/whisper.worker-*.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: `const seen = [];
      onmessage = ({ data }) => {
        seen.push(data.type === 'infer' ? 'infer:' + data.language : data.type);
        if (data.type === 'load') postMessage({ type: 'loaded' });
        if (data.type === 'detect') postMessage({ type: 'detected', scores: { languages: { en: 0.1, es: 0.9 }, noSpeech: 0 } });
        if (data.type === 'infer') postMessage({ type: 'result', chunks: [{ timestamp: [0, 1], text: seen.join(' ') }] });
      };`,
  }));
  await page.goto('/');
  await page.getByLabel('Choose audio file').setInputFiles(tone(2));
  const button = page.getByRole('button', { name: 'Transcribe locally' });
  const notice = page.getByTestId('detected-language');
  await button.click();
  await expect(page.getByLabel('Caption 1 text')).toHaveValue('load detect infer:es');
  await expect(notice).toContainText('Detected language: Spanish');

  await page.getByLabel('Speech language').fill('French');
  await button.click();
  await expect(page.getByLabel('Caption 1 text')).toHaveValue('load infer:french');
  await expect(notice).toHaveCount(0);
});

test('runs real Whisper locally from an optional short speech fixture', async ({ page, context, baseURL }) => {
  const fixture = process.env.STUDIO_SPEECH_FIXTURE;
  test.skip(!fixture, 'Set STUDIO_SPEECH_FIXTURE to a short speech WAV.');
  test.setTimeout(480000);
  const original = await readFile(fixture!);
  const backend = process.env.STUDIO_SPEECH_BACKEND === 'webgpu' ? 'WebGPU' : 'WASM';
  const cache = process.env.STUDIO_MODEL_ASSET_CACHE;
  if (cache) {
    await context.route('**/assets/whisper.worker-*.js', async route => {
      const original = await route.fetch();
      const workerScript = await original.text();
      const headers = original.headers();
      delete headers['content-length'];
      delete headers['content-encoding'];
      const modelOrigin = new URL('/__studio-test-assets/', baseURL).href;
      await route.fulfill({
        response: original,
        headers,
        body: workerScript.replaceAll('https://huggingface.co/', modelOrigin),
      });
    });
  }
  if (backend === 'WASM') await context.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  const outbound: { url: string; method: string; body: string | null }[] = [];
  context.on('request', request => {
    if (request.url().startsWith('https://')) {
      outbound.push({ url: request.url(), method: request.method(), body: request.postData() });
    }
  });
  await page.goto('/');
  await page.getByLabel('Choose audio file').setInputFiles(fixture!);
  // With an expected language, leave the field blank so the real model has to detect it.
  const expectedLanguage = process.env.STUDIO_SPEECH_EXPECTED_LANGUAGE;
  if (!expectedLanguage) await page.getByLabel('Speech language').fill('english');
  await page.evaluate(() => {
    const status = document.querySelector('[role=status]')!;
    const seen: string[] = [];
    const observation = new MutationObserver(() => {
      if (status.textContent) seen.push(status.textContent);
    });
    observation.observe(status, { childList: true, characterData: true, subtree: true });
    Object.defineProperty(window, '__studioTestStatuses', { value: seen });
  });
  await page.getByRole('button', { name: 'Transcribe locally' }).click();
  await expect(page.getByRole('status')).toHaveText(/captions ready|Processing stopped|No speech captions found/, { timeout: 450000 });
  expect(await page.getByRole('alert').allTextContents()).toEqual([]);
  await expect(page.getByRole('status')).toHaveText(/captions ready/);
  await expect(page.getByLabel('Caption 1 text')).not.toBeEmpty();
  if (expectedLanguage) await expect(page.getByTestId('detected-language')).toContainText(expectedLanguage);
  expect(Number(await page.getByLabel('End (s)', { exact: true }).first().inputValue())).toBeGreaterThan(0);
  const statuses = await page.evaluate(() => (window as Window & {
    __studioTestStatuses?: string[];
  }).__studioTestStatuses);
  expect(statuses).toContain('Transcribing with ' + backend);
  if (backend === 'WebGPU') expect(statuses).not.toContain('Transcribing with WASM');
  expect(await readFile(fixture!)).toEqual(original);
  if (cache) expect(outbound).toEqual([]);
  else expect(outbound.length).toBeGreaterThan(0);
  expect(outbound.every(request => request.method === 'GET' && request.body === null)).toBe(true);
  console.log(backend, await page.getByRole('status').textContent(), await page.getByText(/sampled JS heap peak|JS heap metric unavailable/).textContent());
});




test('keeps audio and caption editing available without video encoders', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'VideoEncoder', { value: undefined }));
  await page.goto('/');
  await page.getByLabel('Choose audio file').setInputFiles(tone(1));
  await expect(page.getByText('No supported encoder pair')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Generate video' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Add caption' })).toBeEnabled();
});



test('renders VP8 and Opus WebM when AAC is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    const original = AudioEncoder.isConfigSupported.bind(AudioEncoder);
    AudioEncoder.isConfigSupported = config => config.codec.startsWith('mp4a')
      ? Promise.resolve({ supported: false, config })
      : original(config);
  });
  await page.goto('/');
  await page.getByLabel('Choose audio file').setInputFiles(tone(1));
  await expect(page.getByText('WebM', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Generate video' }).click();
  await expect(page.getByRole('button', { name: 'Download WEBM' })).toBeVisible();
  await expect.poll(() => page.locator('video').evaluate(node => (node as HTMLVideoElement).readyState))
    .toBeGreaterThanOrEqual(2);
});

test('cancels Whisper while model assets are pending', async ({ page, context }) => {
  await context.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  const held = Promise.withResolvers<void>();
  await context.route('https://huggingface.co/**', async route => {
    await held.promise;
    await route.abort().catch(() => undefined);
  });
  try {
    await page.goto('/');
    await page.getByLabel('Choose audio file').setInputFiles(tone(1));
    const requested = page.waitForRequest('https://huggingface.co/**');
    await page.getByRole('button', { name: 'Transcribe locally' }).click();
    await requested;
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('status')).toHaveText('Cancelled');
    await expect(page.getByRole('button', { name: 'Transcribe locally' })).toBeEnabled();
  } finally {
    held.resolve();
  }
});

test('compresses, cleans, extracts and splits local audio with playable timelines', async ({ page, context }) => {
  const remote: string[] = [];
  await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), route => {
    remote.push(route.request().url());
    return route.abort();
  });
  await page.goto('/');
  const original = tone(4);
  await page.getByLabel('Choose audio file').setInputFiles(original);
  const tools = page.getByRole('region', { name: 'Audio tools' });
  const exportButton = tools.getByRole('button', { name: 'Export audio' });
  const durationOf = async (label: string, seconds: number) => {
    await expect.poll(async () => {
      const duration = await tools.getByLabel(label).evaluate(node => (node as HTMLAudioElement).duration);
      return Math.abs(duration - seconds);
    }).toBeLessThan(0.06);
  };

  await tools.getByLabel('Voice processing').selectOption('voice');
  await tools.getByLabel('Audio bitrate').selectOption('32000');
  await exportButton.click();
  await durationOf('Full recording preview', 4);

  const download = page.waitForEvent('download');
  await tools.getByRole('button', { name: /Download full recording/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^tone-audio\.(m4a|ogg)$/);
  expect((await readFile(await file.path())).length).toBeLessThan(original.buffer.length / 2);

  await tools.getByLabel('Audio to export').selectOption('range');
  await tools.getByLabel('Start (s)', { exact: true }).fill('1.125');
  await tools.getByLabel('End (s)', { exact: true }).fill('2.625');
  await exportButton.click();
  await durationOf('Selected range preview', 1.5);

  await tools.getByLabel('Audio to export').selectOption('split');
  const splitTimes = tools.getByLabel('Split times (s)');
  await splitTimes.fill('0');
  await expect(exportButton).toBeDisabled();
  await splitTimes.fill('1.25');
  await exportButton.click();
  await durationOf('Part 1 preview', 1.25);
  await durationOf('Part 2 preview', 2.75);
  await expect(tools.locator('audio')).toHaveCount(2);

  await page.locator('audio').first().evaluate(async node => {
    const player = node as HTMLAudioElement;
    const sought = new Promise<void>(resolve => player.addEventListener('seeked', () => resolve(), { once: true }));
    player.currentTime = 3;
    await sought;
  });
  await tools.getByRole('button', { name: 'Add playhead to splits' }).click();
  await expect(splitTimes).toHaveValue('1.25, 3');
  await exportButton.click();
  await durationOf('Part 1 preview', 1.25);
  await durationOf('Part 2 preview', 1.75);
  await durationOf('Part 3 preview', 1);
  await page.getByRole('button', { name: 'Clear audio exports' }).click();
  await expect(page.getByRole('status')).toHaveText('Temporary audio files cleared');
  await expect(tools.locator('audio')).toHaveCount(0);
  expect(remote).toEqual([]);
});

test('generates a moving automatic video from only local audio', async ({ page, context }) => {
  const remote: string[] = [];
  await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), route => {
    remote.push(route.request().url());
    return route.abort();
  });
  await page.goto('/');
  await page.getByLabel('Choose audio file').setInputFiles(tone(11));
  await expect(page.getByLabel('Visual style')).toHaveValue('auto');
  await page.getByRole('button', { name: 'Generate video' }).click();
  const preview = page.locator('video');
  await expect(preview).toBeVisible();
  const result = await preview.evaluate(async node => {
    const video = node as HTMLVideoElement & { captureStream(): MediaStream };
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 27;
    const ctx = canvas.getContext('2d')!;
    async function frameAt(time: number) {
      const sought = new Promise<void>(resolve => video.addEventListener('seeked', () => resolve(), { once: true }));
      video.currentTime = time;
      await sought;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    }
    const first = await frameAt(1);
    const later = await frameAt(10);
    const difference = first.reduce((sum, pixel, index) => sum + Math.abs(pixel - later[index]), 0) / first.length;
    return { duration: video.duration, difference, audioTracks: video.captureStream().getAudioTracks().length };
  });
  expect(result.duration).toBeCloseTo(11, 1);
  expect(result.difference).toBeGreaterThan(10);
  expect(result.audioTracks).toBe(1);
  expect(remote).toEqual([]);
});

test('animates the AI landscape and loops both public clips offline', async ({ page, context }) => {
  const remote: string[] = [];
  await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), route => {
    remote.push(route.request().url());
    return route.abort();
  });
  await page.goto('/');
  await page.getByLabel('Choose audio file').setInputFiles(tone(14));
  for (const style of ['ai-landscape', 'ai-swans', 'beach']) {
    await page.getByLabel('Visual style').selectOption(style);
    await page.getByRole('button', { name: 'Generate video' }).click();
    await expect(page.getByRole('button', { name: /Download (MP4|WEBM)/ })).toBeVisible();
    const preview = page.locator('video');
    await expect.poll(() => preview.evaluate(node => Math.abs((node as HTMLVideoElement).duration - 14))).toBeLessThan(0.05);
  }
  expect(remote).toEqual([]);
});

for (const style of ['mountains', 'forest', 'ocean', 'abstract']) {
  test(`previews and exports the chosen ${style} scene with motion and readable captions`, async ({ page, context }) => {
    const remote: string[] = [];
    await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), route => {
      remote.push(route.request().url());
      return route.abort();
    });
    // Reduced motion holds the preview on its first frame, so it can be compared with the export's.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.getByLabel('Choose audio file').setInputFiles(tone(6));
    await page.getByLabel('Visual style').selectOption(style);
    const scenePreview = page.getByRole('img', { name: 'Scene preview' });
    const previewFrame = () => scenePreview.evaluate(node => {
      const small = document.createElement('canvas');
      small.width = 96;
      small.height = 54;
      const ctx = small.getContext('2d')!;
      ctx.drawImage(node as HTMLCanvasElement, 0, 0, 96, 54);
      return Array.from(ctx.getImageData(0, 0, 96, 54).data);
    });
    await expect.poll(async () => (await previewFrame()).some((value, index) => index % 4 !== 3 && value > 60)).toBe(true);
    const still = await previewFrame();
    await page.waitForTimeout(300);
    expect(await previewFrame()).toEqual(still);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(async () => (await previewFrame()).some((value, index) => value !== still[index])).toBe(true);

    await page.getByRole('button', { name: 'Add caption' }).click();
    await page.getByLabel('Caption 1 text').fill('A readable caption');
    await page.getByLabel('Start (s)', { exact: true }).first().fill('4');
    await page.getByLabel('End (s)', { exact: true }).first().fill('6');
    await page.getByRole('button', { name: 'Generate video' }).click();
    await expect(page.getByRole('button', { name: /Download (MP4|WEBM)/ })).toBeVisible({ timeout: 20000 });
    const video = page.locator('video');
    await expect.poll(() => video.evaluate(node => (node as HTMLVideoElement).readyState)).toBeGreaterThanOrEqual(2);

    const exported = await video.evaluate(async node => {
      const element = node as HTMLVideoElement;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      async function frameAt(time: number, w: number, h: number) {
        if (element.currentTime !== time) {
          const sought = new Promise<void>(resolve => element.addEventListener('seeked', () => resolve(), { once: true }));
          element.currentTime = time;
          await sought;
        }
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(element, 0, 0, w, h);
      }
      const read = (x: number, y: number, w: number, h: number) => Array.from(ctx.getImageData(x, y, w, h).data);
      await frameAt(0, 96, 54);
      const first = read(0, 0, 96, 54);
      await frameAt(3.5, 96, 54);
      const later = read(0, 0, 96, 54);
      await frameAt(5, 960, 540);
      return { first, later, caption: read(300, 466, 360, 32) };
    });
    const difference = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
    expect(difference(still, exported.first)).toBeLessThan(6);
    expect(difference(exported.first, exported.later)).toBeGreaterThan(0.5);

    // White text on a dark panel, whatever the scene behind it looks like.
    const greens = exported.caption.filter((_, index) => index % 4 === 1);
    expect(greens.filter(value => value > 200).length).toBeGreaterThan(200);
    expect(greens.filter(value => value < 70).length).toBeGreaterThan(greens.length / 2);
    expect(remote).toEqual([]);
  });
}

test('reports finished video, requests a download, and explains a render failure', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('contentinfo')).toHaveText('made with love by Talal');
  await page.getByLabel('Choose audio file').setInputFiles(tone(1));
  const notice = page.getByRole('region', { name: 'Video result' });
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Generate video' }).click();
  const file = await downloaded;
  expect((await readFile(await file.path())).length).toBeGreaterThan(1000);
  console.log('Verified automatic browser download:', file.suggestedFilename());
  await expect(notice).toContainText('Your video is finished');
  await expect(notice).toContainText('Download requested');
  await expect(notice).toContainText(file.suggestedFilename());
  await expect(page).toHaveTitle(/^Video ready/);
  await notice.getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice).toHaveCount(0);
  await expect(page).toHaveTitle('AudioMotion Studio');

  await page.getByRole('button', { name: 'Add caption' }).click();
  await page.getByRole('button', { name: 'Generate video' }).click();
  await expect(notice).toContainText('The video was not created');
  await expect(notice).toContainText('Correct the highlighted captions');
  await expect(page).toHaveTitle(/^Video failed/);
});
