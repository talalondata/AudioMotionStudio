import { useEffect, useState } from 'react';
import { audioRanges, parseSplitTimes } from './media/audio-edit';
import type { AudioSelection } from './media/audio-edit';
import { exportAudio, speechBitrates } from './media/export-audio';
import { clearScratch } from './media/scratch';
import type { VoiceCleanup } from './media/voice-cleanup';
import type { Progress } from './transcription/types';

type AudioResult = Awaited<ReturnType<typeof exportAudio>>;

interface AudioToolsProps {
  file: File;
  baseName: string;
  duration: number;
  busy: boolean;
  storageAvailable: boolean;
  playhead: () => number;
  download: (link: string, name: string) => void;
  run: (operation: string, task: (signal: AbortSignal, progress: Progress) => Promise<string>) => Promise<void>;
}

function sizeLabel(bytes: number) {
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(2)} MiB` : `${(bytes / 1024).toFixed(1)} KiB`;
}

export function AudioTools({
  file, baseName, duration, busy, storageAvailable, playhead, download, run,
}: AudioToolsProps) {
  const [mode, setMode] = useState<AudioSelection['kind']>('full');
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(duration);
  const [splits, setSplits] = useState(String(Math.round(duration * 500) / 1000));
  const [bitrate, setBitrate] = useState(48000);
  const [cleanup, setCleanup] = useState<VoiceCleanup>('off');
  const [result, setResult] = useState<AudioResult>();

  useEffect(() => () => { void result?.dispose().catch(console.error); }, [result]);

  const selection: AudioSelection = mode === 'split'
    ? { kind: mode, at: parseSplitTimes(splits) }
    : mode === 'range' ? { kind: mode, start, end } : { kind: mode };
  let validation = '';
  try {
    audioRanges(selection, duration);
  } catch (error) {
    validation = error instanceof Error ? error.message : String(error);
  }

  function playheadSeconds() {
    return Math.max(0, Math.min(duration, Math.round(playhead() * 1000) / 1000));
  }

  function markTime(label: string, seconds: number, set: (time: number) => void) {
    return (
      <div className="audio-time">
        <label>{label}
          <input type="number" min="0" max={duration} step="any" value={Number.isFinite(seconds) ? seconds : ''}
            disabled={busy} onChange={event => set(event.target.valueAsNumber)} />
        </label>
        <button className="secondary" type="button" disabled={busy}
          onClick={() => set(playheadSeconds())}>
          Use playhead for {label.split(' ')[0].toLowerCase()}
        </button>
      </div>
    );
  }

  return (
    <section className="panel audio-tools" aria-labelledby="audio-tools-heading">
      <h2 id="audio-tools-heading">Audio tools</h2>
      <div className="audio-options">
        <label>Audio to export
          <select value={mode} disabled={busy} onChange={event => setMode(event.target.value as AudioSelection['kind'])}>
            <option value="full">Full recording</option>
            <option value="range">Extract a time range</option>
            <option value="split">Split at chosen times</option>
          </select>
        </label>
        <label>Voice processing
          <select value={cleanup} disabled={busy} onChange={event => setCleanup(event.target.value as VoiceCleanup)}>
            <option value="off">Off</option>
            <option value="noise">Reduce background noise</option>
            <option value="voice">Clean voice</option>
          </select>
        </label>
        <label>Audio bitrate
          <select value={bitrate} disabled={busy} onChange={event => setBitrate(Number(event.target.value))}>
            {speechBitrates.map(rate => <option key={rate} value={rate}>{rate / 1000} kbps</option>)}
          </select>
        </label>
      </div>
      <p className="details">Exports mono audio. A lower bitrate uses less space. Clean voice also filters rumble and smooths peaks.</p>
      {mode === 'range' && <div className="audio-options">
        {markTime('Start (s)', start, setStart)}
        {markTime('End (s)', end, setEnd)}
      </div>}
      {mode === 'split' && <div className="audio-time">
        <label>Split times (s)
          <input type="text" value={splits} placeholder="60, 125.5, 300" disabled={busy}
            onChange={event => setSplits(event.target.value)} />
        </label>
        <button className="secondary" type="button" disabled={busy}
          onClick={() => setSplits(current => [...current.split(/[\s,;]+/).filter(Boolean), playheadSeconds()].join(', '))}>
          Add playhead to splits
        </button>
      </div>}
      {validation && <p className="details error">{validation}</p>}
      {!storageAvailable && <p className="details">Audio export requires browser private file storage.</p>}
      <button className="audio-export-button" disabled={busy || !storageAvailable || Boolean(validation)}
        onClick={() => void run('Preparing audio export', async (signal, update) => {
          await result?.dispose();
          setResult(undefined);
          const next = await exportAudio(file, { bitrate, cleanup, selection }, signal, update);
          if (signal.aborted) {
            await next.dispose();
            signal.throwIfAborted();
          }
          setResult(next);
          return next.clips.length === 1 ? 'Audio export ready' : 'Split audio files ready';
        })}>Export audio</button>
      {result && <div className="audio-results">
        {result.clips.map(clip => <div className="audio-result" key={clip.suffix}>
          <strong>{clip.label}</strong>
          <span className="details"> · {clip.start.toFixed(3)}–{clip.end.toFixed(3)} s · {sizeLabel(clip.size)}</span>
          <audio aria-label={`${clip.label} preview`} src={clip.link} controls preload="metadata" />
          <button className="secondary" disabled={busy}
            onClick={() => download(clip.link, `${baseName}-${clip.suffix}.${clip.extension}`)}>
            Download {clip.label.toLowerCase()} ({clip.extension.toUpperCase()})
          </button>
        </div>)}
        <button className="secondary" disabled={busy} onClick={() => void run('Clearing audio exports', async () => {
          await result.dispose();
          setResult(undefined);
          await clearScratch('audio');
          return 'Temporary audio files cleared';
        })}>Clear audio exports</button>
      </div>}
    </section>
  );
}