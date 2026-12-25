import { ADTS, AudioBufferSink, BlobSource, FLAC, Input, MP3, MP4, OGG, WAVE, WEBM } from 'mediabunny';

export async function openAudio(file: File) {
  if (!file.size) throw new Error('The selected file is empty.');
  const input = new Input({ formats: [WAVE, MP3, MP4, ADTS, FLAC, OGG, WEBM], source: new BlobSource(file) });
  try {
    const format = await input.getFormat();
    const track = await input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) {
      throw new Error('This browser cannot decode the audio track. Try PCM WAV or MP3.');
    }
    const [start, end] = await Promise.all([track.getFirstTimestamp(), track.computeDuration()]);
    if (!Number.isFinite(end - start) || end <= start) throw new Error('The audio duration is invalid.');
    return { input, track, start, duration: end - start, format: format.name };
  } catch (error) {
    input.dispose();
    throw error;
  }
}

export const speechRate = 16000;
export const windowSeconds = 24;
const overlapSeconds = 2;
export type SpeechWindow = { samples: Float32Array; offset: number; keepFrom: number; keepTo: number };

export async function* speechWindows(file: File, signal: AbortSignal): AsyncGenerator<SpeechWindow> {
  const { input, track, start, duration } = await openAudio(file);
  const total = Math.ceil(duration * speechRate);
  const length = windowSeconds * speechRate;
  const overlap = overlapSeconds * speechRate;
  const step = length - overlap;
  let offset = 0;
  let samples = new Float32Array(Math.min(length, total));
  const current = (): SpeechWindow => ({
    samples, offset: offset / speechRate,
    keepFrom: (offset ? offset + overlap / 2 : 0) / speechRate,
    keepTo: Math.min(total, offset + samples.length - (offset + samples.length < total ? overlap / 2 : 0)) / speechRate,
  });
  try {
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
      signal.throwIfAborted();
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
      const begin = Math.round((timestamp - start) * speechRate);
      const end = Math.min(total, begin + Math.round(buffer.duration * speechRate));
      for (let index = Math.max(0, begin, offset); index < end; index++) {
        while (index >= offset + samples.length) {
          const completed = current();
          const next = new Float32Array(Math.min(length, total - offset - step));
          next.set(samples.subarray(step));
          offset += step;
          samples = next;
          yield completed;
          signal.throwIfAborted();
        }
        const position = (index - begin) * buffer.sampleRate / speechRate;
        const left = Math.min(buffer.length - 1, Math.floor(position));
        const right = Math.min(buffer.length - 1, left + 1);
        const fraction = position - left;
        let value = 0;
        for (const channel of channels) value += channel[left] * (1 - fraction) + channel[right] * fraction;
        samples[index - offset] = value / channels.length;
      }
    }
    // Emit any final window, including silence in a gap at the end of the track.
    while (offset + samples.length < total) {
      const completed = current();
      const next = new Float32Array(Math.min(length, total - offset - step));
      next.set(samples.subarray(step));
      offset += step;
      samples = next;
      yield completed;
      signal.throwIfAborted();
    }
    yield current();
  } finally {
    input.dispose();
  }
}

