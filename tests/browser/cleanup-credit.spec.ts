import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

function recording() {
  const sampleRate = 48000;
  const wav = Buffer.alloc(44 + 2 * sampleRate);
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
  wav.writeUInt32LE(wav.length - 44, 40);
  return { name: 'recording.wav', mimeType: 'audio/wav', buffer: wav };
}

async function scratchFiles(page: Page) {
  return page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    try {
      const dir = await root.getDirectoryHandle('audiomotion-audio-v1');
      const entries = dir as FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };
      const files: string[] = [];
      for await (const name of entries.keys()) files.push(name);
      return files;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotFoundError') return [];
      throw error;
    }
  });
}

test.beforeEach(async ({ context }) => {
  await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), route => route.abort());
});

test('clears exported audio left after reloading without importing a new source', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose audio file').setInputFiles(recording());
  await page.getByRole('button', { name: 'Export audio', exact: true }).click();
  await expect(page.getByLabel('Full recording preview')).toBeVisible();
  const filesBeforeReload = await scratchFiles(page);
  expect(filesBeforeReload).toHaveLength(1);
  expect(filesBeforeReload[0]).toMatch(/^audio\.(m4a|ogg)$/);

  await page.reload();
  await expect(page.getByLabel('Full recording preview')).toHaveCount(0);
  expect(await scratchFiles(page)).toEqual(filesBeforeReload);
  const clear = page.getByRole('button', { name: 'Clear audio exports', exact: true });
  await expect(clear).toBeEnabled();
  await clear.click();
  await expect.poll(() => scratchFiles(page)).toEqual([]);
});

test('keeps rendered footage credit paired with the preview until regeneration', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose audio file').setInputFiles(recording());

  const style = page.getByLabel('Visual style');
  const generate = page.getByRole('button', { name: 'Generate video', exact: true });
  const preview = page.locator('video');
  const renderedSource = page.getByLabel('Rendered visual source', { exact: true });
  const selectedSource = page.getByLabel('Selected visual source', { exact: true });

  await style.selectOption('beach');
  await generate.click();
  await expect(renderedSource.getByRole('link', { name: /Cloudy Beach/ })).toBeVisible({ timeout: 20000 });
  const originalPreview = await preview.getAttribute('src');
  expect(originalPreview).toMatch(/^blob:/);

  await style.selectOption('ai-swans');
  await expect(preview).toHaveAttribute('src', originalPreview!);
  await expect(renderedSource.getByRole('link', { name: /Cloudy Beach/ })).toBeVisible();
  await expect(selectedSource.getByRole('link', { name: /Late Afternoon Swans/ })).toBeVisible();

  await generate.click();
  await expect(renderedSource.getByRole('link', { name: /Late Afternoon Swans/ })).toBeVisible({ timeout: 20000 });
  await expect(preview).not.toHaveAttribute('src', originalPreview!);
});
