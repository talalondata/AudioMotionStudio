import { BlobSource, CanvasSink, Input, MP4, WEBM } from 'mediabunny';
import type { AudioSample } from 'mediabunny';
import type { Caption } from '../captions/captions';
import { makeAnimatedScenes } from './animated-scenes';
import { hasPublicFootage, publicFootage } from './background-options';
import type { BackgroundStyle } from './background-options';
import { frameRate, height, width } from './painter';
import { planScenes, sceneAt } from './scene-plan';

type Background = {
  draw: (time: number, energy: number) => void | Promise<void>;
  dispose?: () => void | Promise<void>;
};

function staticWave(context: CanvasRenderingContext2D): Background {
  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, '#101826');
  background.addColorStop(1, '#17443f');
  return { draw() {
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    context.strokeStyle = '#68d8bb';
    context.lineWidth = 3;
    context.beginPath();
    for (let x = 0; x <= 400; x += 2) {
      const y = height / 2 + Math.sin(x / 11) * Math.sin(Math.PI * x / 400) ** 2 * 42;
      context.lineTo((width - 400) / 2 + x, y);
    }
    context.stroke();
  } };
}

function animatedBackground(
  style: 'auto' | 'mountains' | 'forest' | 'ocean' | 'abstract',
  context: CanvasRenderingContext2D, duration: number, cues: readonly Caption[],
): Background {
  const render = makeAnimatedScenes(context, width, height);
  let energy = 0;
  if (style !== 'auto') return { draw(time, level) {
    energy += (level - energy) * 0.28;
    render(style, time, energy);
  } };

  const plan = planScenes(duration, cues);
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  const layerContext = layer.getContext('2d', { alpha: false });
  const renderLayer = layerContext && makeAnimatedScenes(layerContext, width, height);
  return { draw(time, level) {
    energy += (level - energy) * 0.28;
    const { scene, previous, alpha } = sceneAt(plan, time);
    if (alpha === 1 || !renderLayer) {
      render(scene, time, energy);
      return;
    }
    render(previous, time, energy);
    renderLayer(scene, time, energy);
    context.save();
    context.globalAlpha = alpha;
    context.drawImage(layer, 0, 0);
    context.restore();
  } };
}

async function loadVisual(file: string, signal: AbortSignal) {
  const response = await fetch(`${import.meta.env.BASE_URL}visuals/${file}`, { signal });
  if (!response.ok) throw new Error('This visual could not be loaded. Choose another visual style and try again.');
  return response.blob();
}

async function photoBackground(context: CanvasRenderingContext2D, signal: AbortSignal): Promise<Background> {
  const photo = await createImageBitmap(await loadVisual('ai-alpine-lake.jpg', signal));
  if (signal.aborted) {
    photo.close();
    signal.throwIfAborted();
  }
  const cover = Math.max(width / photo.width, height / photo.height);
  return {
    draw(time) {
      const phase = time * 0.16;
      const scale = cover * (1.10 + 0.04 * Math.sin(phase));
      const w = photo.width * scale;
      const h = photo.height * scale;
      context.drawImage(photo, (width - w) * (0.5 + 0.25 * Math.sin(phase * 0.8)),
        (height - h) * (0.5 + 0.2 * Math.cos(phase)), w, h);
    },
    dispose: () => photo.close(),
  };
}

function* loopingTimestamps(duration: number, start: number, clipLength: number) {
  for (let frame = 0; frame / frameRate < duration; frame++) {
    yield start + (frame / frameRate) % clipLength;
  }
}

async function footageBackground(
  file: string, context: CanvasRenderingContext2D, duration: number, signal: AbortSignal,
): Promise<Background> {
  const input = new Input({ formats: [WEBM, MP4], source: new BlobSource(await loadVisual(file, signal)) });
  const abort = () => input.dispose();
  signal.addEventListener('abort', abort, { once: true });
  const dispose = () => {
    signal.removeEventListener('abort', abort);
    input.dispose();
  };
  try {
    signal.throwIfAborted();
    const track = await input.getPrimaryVideoTrack();
    if (!track || !await track.canDecode()) {
      throw new Error('This browser cannot decode the selected public clip. Try an animated scene.');
    }
    const [start, end] = await Promise.all([track.getFirstTimestamp(), track.computeDuration()]);
    const clipLength = end - start;
    if (!Number.isFinite(clipLength) || clipLength <= 0) throw new Error('The public clip could not be read.');
    const sink = new CanvasSink(track, { width, height, fit: 'cover', poolSize: 2, alpha: false });
    const frames = sink.canvasesAtTimestamps(loopingTimestamps(duration, start, clipLength));
    return {
      async draw() {
        signal.throwIfAborted();
        const { value } = await frames.next();
        if (!value) throw new Error('A frame from the selected public clip could not be decoded.');
        context.drawImage(value.canvas, 0, 0);
      },
      async dispose() {
        try {
          await frames.return();
        } finally {
          dispose();
        }
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

export async function prepareBackground(
  style: BackgroundStyle, context: CanvasRenderingContext2D,
  duration: number, cues: readonly Caption[], signal: AbortSignal,
): Promise<Background> {
  if (style === 'static') return staticWave(context);
  if (style === 'ai-landscape') return photoBackground(context, signal);
  if (hasPublicFootage(style)) return footageBackground(publicFootage[style].file, context, duration, signal);
  return animatedBackground(style, context, duration, cues);
}

export function makeEnergyReader() {
  let plane = new Float32Array(0);
  return (sample: AudioSample) => {
    const length = sample.numberOfFrames;
    if (plane.length < length) plane = new Float32Array(length);
    let sum = 0;
    const channels = Math.min(2, sample.numberOfChannels);
    for (let channel = 0; channel < channels; channel++) {
      sample.copyTo(plane, { planeIndex: channel, format: 'f32-planar' });
      for (let frame = 0; frame < length; frame += 8) sum += plane[frame] ** 2;
    }
    const rms = Math.sqrt(sum / Math.max(1, Math.ceil(length / 8) * channels));
    return 1 - Math.exp(-6 * rms);
  };
}