import {
  AudioSampleSink, AudioSampleSource, CanvasSource, Mp4OutputFormat, Output, StreamTarget,
  WebMOutputFormat, canEncodeAudio, canEncodeVideo,
} from 'mediabunny';
import { validCaption } from '../captions/captions';
import type { Caption } from '../captions/captions';
import type { Progress } from '../transcription/types';
import { openAudio } from './audio';
import type { BackgroundStyle } from './background-options';
import { frameRate, height, makeCaptionPainter, width } from './painter';
import { makeEnergyReader, prepareBackground } from './video-background';
import { withScratch } from './scratch';

const audioBitrate = 128000;
const videoBitrate = 900000;

export async function probeExport(numberOfChannels: number, sampleRate: number) {
  const video = { width, height, frameRate, bitrate: videoBitrate };
  const audio = { numberOfChannels, sampleRate, bitrate: audioBitrate };
  const [avc, aac, vp8, opus] = await Promise.all([
    canEncodeVideo('avc', video), canEncodeAudio('aac', audio),
    canEncodeVideo('vp8', video), canEncodeAudio('opus', audio),
  ]);
  return { mp4: avc && aac, webm: vp8 && opus };
}

export async function renderVideo(
  file: File, captions: Caption[], signal: AbortSignal, progress: Progress,
  style: BackgroundStyle = 'static', sceneCues: readonly Caption[] = [],
) {
  const scratch = await withScratch(signal, async directory => {
    const { input, track, start, duration } = await openAudio(file);
    let output: Output | undefined;
    let background: Awaited<ReturnType<typeof prepareBackground>> | undefined;
    let writable: FileSystemWritableFileStream | undefined;
    try {
      if (!captions.every(cue => validCaption(cue, duration))) throw new Error('Correct the highlighted captions before rendering.');
      const codecs = await probeExport(track.numberOfChannels, track.sampleRate);
      if (!codecs.mp4 && !codecs.webm) throw new Error('No supported video and audio encoding pair for this track. Try current Chrome or Edge, or a stereo WAV at 48 kHz.');
      signal.throwIfAborted();

      const extension = codecs.mp4 ? 'mp4' : 'webm';
      const handle = await directory.getFileHandle(`render.${extension}`, { create: true });
      writable = await handle.createWritable();
      output = new Output({
        format: codecs.mp4 ? new Mp4OutputFormat({ fastStart: false }) : new WebMOutputFormat(),
        target: new StreamTarget(writable, { chunked: true, chunkSize: 1024 * 1024 }),
      });
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Canvas 2D is unavailable.');
      progress(null, 'Preparing video visuals');
      const visual = await prepareBackground(style, context, duration, sceneCues, signal);
      background = visual;
      const paintCaptions = makeCaptionPainter(context, captions);
      const readEnergy = style === 'auto' || style === 'abstract' ? makeEnergyReader() : undefined;
      const video = new CanvasSource(canvas, { codec: codecs.mp4 ? 'avc' : 'vp8', bitrate: videoBitrate });
      const audio = new AudioSampleSource({ codec: codecs.mp4 ? 'aac' : 'opus', bitrate: audioBitrate });
      output.addVideoTrack(video, { frameRate });
      output.addAudioTrack(audio);
      await output.start();

      let frame = 0;
      const addFramesUntil = async (limit: number, energy: number) => {
        while (frame / frameRate < Math.min(limit, duration)) {
          signal.throwIfAborted();
          const time = frame / frameRate;
          await visual.draw(time, energy);
          paintCaptions(time);
          await video.add(time, Math.min(1 / frameRate, duration - time), { keyFrame: frame % (frameRate * 4) === 0 });
          frame++;
          if (frame % frameRate === 0) progress(time / duration, `Rendering ${extension.toUpperCase()}`);
        }
      };

      for await (const sample of new AudioSampleSink(track).samples()) {
        try {
          signal.throwIfAborted();
          sample.setTimestamp(Math.max(0, sample.timestamp - start));
          await audio.add(sample);
          await addFramesUntil(sample.timestamp + sample.duration, readEnergy?.(sample) ?? 0);
        } finally {
          sample.close();
        }
      }
      audio.close();
      await addFramesUntil(duration, 0);
      video.close();
      signal.throwIfAborted();
      progress(null, 'Finalizing video');
      await output.finalize();
      signal.throwIfAborted();

      await background.dispose?.();
      background = undefined;
      const snapshot = await handle.getFile();
      const link = URL.createObjectURL(new Blob([snapshot], { type: `video/${extension}` }));
      return { link, extension, size: snapshot.size };
    } catch (error) {
      await output?.cancel().catch(() => undefined);
      await writable?.abort().catch(() => undefined);
      throw error;
    } finally {
      try {
        await background?.dispose?.();
      } finally {
        input.dispose();
      }
    }
  });
  return {
    ...scratch.value,
    dispose() {
      URL.revokeObjectURL(scratch.value.link);
      return scratch.release();
    },
  };
}
