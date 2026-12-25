import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// Synthetic VP8 + Opus. Video starts at zero and audio starts around two seconds.
const fixture = fileURLToPath(new URL('./fixtures/delayed-audio.webm', import.meta.url));

test('uses the audible track time when splitting at the source playhead', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Choose audio file').setInputFiles(fixture);

  const source = page.getByRole('region', { name: 'Source audio' }).locator('audio');
  await expect.poll(() => source.evaluate(player => (player as HTMLAudioElement).duration)).toBeGreaterThan(4.8);
  await source.evaluate(async node => {
    const player = node as HTMLAudioElement;
    const seeked = new Promise<void>(resolve => player.addEventListener('seeked', () => resolve(), { once: true }));
    player.currentTime = 2.25;
    await seeked;
  });

  const tools = page.getByRole('region', { name: 'Audio tools' });
  await tools.getByLabel('Audio to export').selectOption('split');
  const splitTimes = tools.getByLabel('Split times (s)');
  await splitTimes.fill('');
  await tools.getByRole('button', { name: 'Add playhead to splits' }).click();

  const cut = Number(await splitTimes.inputValue());
  expect(cut).toBeCloseTo(0.25, 1);

  await tools.getByRole('button', { name: 'Export audio' }).click();
  const part1 = tools.getByLabel('Part 1 preview');
  const part2 = tools.getByLabel('Part 2 preview');
  await expect(part1).toBeVisible();
  await expect(part2).toBeVisible();
  await expect.poll(() => part1.evaluate((node, expected) => Math.abs((node as HTMLAudioElement).duration - expected), cut))
    .toBeLessThan(0.06);
  await expect.poll(() => part2.evaluate((node, expected) => Math.abs((node as HTMLAudioElement).duration - expected), 3 - cut))
    .toBeLessThan(0.06);
});
