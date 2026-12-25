import {
  AudioSample, AudioSampleSink, AudioSampleSource, Mp4OutputFormat,
  OggOutputFormat, Output, StreamTarget, canEncodeAudio,
} from 'mediabunny';
import type { Progress } from '../transcription/types';
import { openAudio } from './audio';
import { audioRanges } from './audio-edit';
import type { AudioRange, AudioSelection } from './audio-edit';
import { withScratch } from './scratch';
import { createVoiceCleanup } from './voice-cleanup';
import type { VoiceCleanup } from './voice-cleanup';

export interface AudioExportOptions {
  bitrate: number;
  cleanup: VoiceCleanup;
  selection: AudioSelection;
}

export const speechBitrates = [32000, 48000, 64000, 96000] as const;
const sampleRate = 48000;
const numberOfChannels = 1;

type InputAudio = Awaited<ReturnType<typeof openAudio>>;

async function audioCodec(bitrate: number) {
  const options = { bitrate, sampleRate, numberOfChannels };
  if (await canEncodeAudio('aac', options)) return 'aac';
  if (await canEncodeAudio('opus', options)) return 'opus';
  throw new Error('This browser cannot encode AAC or Opus at the selected bitrate.');
}

async function writeClip(
  source: InputAudio, range: AudioRange, handle: FileSystemFileHandle,
  codec: 'aac' | 'opus', options: AudioExportOptions, signal: AbortSignal, report: (seconds: number) => void,
) {
  const writable = await handle.createWritable();
  let output: Output | undefined;
  try {
    output = new Output({
      format: codec === 'aac' ? new Mp4OutputFormat({ fastStart: false }) : new OggOutputFormat(),
      target: new StreamTarget(writable, { chunked: true, chunkSize: 1024 * 1024 }),
    });
    const clean = options.cleanup === 'off' ? undefined : createVoiceCleanup(sampleRate, options.cleanup);
    const audio = new AudioSampleSource({
      codec, bitrate: options.bitrate,
      transform: {
        numberOfChannels, sampleRate,
        process: clean && (sample => {
          const data = new Float32Array(sample.numberOfFrames);
          sample.copyTo(data, { planeIndex: 0, format: 'f32-planar' });
          clean(data);
          return new AudioSample({ data, format: 'f32-planar', numberOfChannels, sampleRate, timestamp: sample.timestamp });
        }),
      },
    });
    output.addAudioTrack(audio);
    await output.start();

    const begin = source.start + range.start;
    const end = source.start + range.end;
    const duration = range.end - range.start;
    let lastUpdate = performance.now();
    let wroteSamples = false;
    for await (const sample of new AudioSampleSink(source.track).samples(begin, end)) {
      let clipped = sample;
      try {
        signal.throwIfAborted();
        const first = Math.max(0, Math.round((begin - sample.timestamp) * sample.sampleRate));
        const last = Math.min(sample.numberOfFrames, Math.round((end - sample.timestamp) * sample.sampleRate));
        if (last <= first) continue;
        if (first > 0 || last < sample.numberOfFrames) clipped = sample.trim(first, last);
        clipped.setTimestamp(Math.max(0, clipped.timestamp - begin));
        await audio.add(clipped);
        wroteSamples = true;
        if (performance.now() - lastUpdate >= 100) {
          lastUpdate = performance.now();
          report(Math.min(duration, clipped.timestamp + clipped.duration));
          // Let the event loop handle cancellation even on a synchronous PCM path.
          await new Promise<void>(resolve => setTimeout(resolve, 0));
        }
      } finally {
        if (clipped !== sample) clipped.close();
        sample.close();
      }
    }
    signal.throwIfAborted();
    if (!wroteSamples) throw new Error('The selected range contains no decodable audio.');
    audio.close();
    await output.finalize();
    signal.throwIfAborted();
    report(duration);
    return handle.getFile();
  } catch (error) {
    await output?.cancel().catch(() => undefined);
    await writable.abort().catch(() => undefined);
    throw error;
  }
}

export async function exportAudio(
  file: File, options: AudioExportOptions, signal: AbortSignal, progress: Progress,
) {
  const scratch = await withScratch(signal, async directory => {
    const source = await openAudio(file);
    try {
      const ranges = audioRanges(options.selection, source.duration);
      const total = ranges.reduce((sum, range) => sum + range.end - range.start, 0);
      const codec = await audioCodec(options.bitrate);
      const extension = codec === 'aac' ? 'm4a' : 'ogg';
      const mime = codec === 'aac' ? 'audio/mp4' : 'audio/ogg';
      const files = [];
      let completed = 0;
      for (const range of ranges) {
        signal.throwIfAborted();
        progress(completed / total, `Encoding ${range.label.toLowerCase()}`);
        const handle = await directory.getFileHandle(`${range.suffix}.${extension}`, { create: true });
        const snapshot = await writeClip(source, range, handle, codec, options, signal, seconds => {
          progress((completed + seconds) / total, `Encoding ${range.label.toLowerCase()}`);
        });
        files.push({ range, snapshot });
        completed += range.end - range.start;
      }
      return { extension, mime, files };
    } finally {
      source.input.dispose();
    }
  }, 'audio');

  const clips = scratch.value.files.map(({ range, snapshot }) => ({
    ...range,
    size: snapshot.size,
    link: URL.createObjectURL(new Blob([snapshot], { type: scratch.value.mime })),
    extension: scratch.value.extension,
  }));
  return {
    clips,
    async dispose() {
      for (const clip of clips) URL.revokeObjectURL(clip.link);
      await scratch.release();
    },
  };
}