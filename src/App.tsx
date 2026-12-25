import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { AudioTools } from './AudioTools';
import { ScenePreview } from './ScenePreview';
import { serializeCaptions, validCaption } from './captions/captions';
import type { Caption } from './captions/captions';
import { openAudio } from './media/audio';
import { backgroundOptions, hasPublicFootage, isSceneStyle, publicFootage } from './media/background-options';
import type { BackgroundStyle } from './media/background-options';
import { heapMiB, storageStatus, webGpuStatus } from './media/compatibility';
import { probeExport, renderVideo } from './media/render';
import { clearScratch } from './media/scratch';
import { languageName } from './transcription/language';
import type { DetectedLanguage } from './transcription/language';
import type { Progress } from './transcription/types';
import { whisperProvider } from './transcription/whisper';

type Source = {
  file: File; url: string; duration: number; format: string;
  codec: string; channels: number; sampleRate: number;
};
type Render = Awaited<ReturnType<typeof renderVideo>>;
type VideoNotice = { kind: 'ready'; name: string; size: number; note?: string } | { kind: 'failed'; reason: string };
type Diagnostics = { operation: string; elapsed: number; sampledPeak?: number };

// Long enough to show every automatic scene before any audio is imported.
const sampleDuration = 36;

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function durationLabel(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function download(link: string, name: string) {
  const anchor = document.createElement('a');
  anchor.href = link;
  anchor.download = name;
  anchor.click();
}

export function App() {
  const [source, setSource] = useState<Source>();
  const [cues, setCues] = useState<Caption[]>([]);
  const [language, setLanguage] = useState('');
  const [detected, setDetected] = useState<DetectedLanguage>();
  const [burn, setBurn] = useState(true);
  const [background, setBackground] = useState<BackgroundStyle>('auto');
  const [matchSpeech, setMatchSpeech] = useState(false);
  const [render, setRender] = useState<Render>();
  const [notice, setNotice] = useState<VideoNotice>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('Ready for audio');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [storage, setStorage] = useState('Checking…');
  const [gpu, setGpu] = useState('Checking…');
  const [codecs, setCodecs] = useState('Import audio to check');
  const [metrics, setMetrics] = useState<Diagnostics>();
  const active = useRef<AbortController | null>(null);
  const player = useRef<HTMLAudioElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void storageStatus().then(setStorage);
    void webGpuStatus().then(setGpu);
    return () => active.current?.abort();
  }, []);
  useEffect(() => () => { if (source) URL.revokeObjectURL(source.url); }, [source]);
  useEffect(() => () => { void render?.dispose().catch(console.error); }, [render]);
  useEffect(() => {
    if (!source) return;
    let current = true;
    setCodecs('Checking…');
    void probeExport(source.channels, source.sampleRate).then(result => {
      if (current) setCodecs(result.mp4 ? 'MP4 · H.264 / AAC' : result.webm ? 'WebM · VP8 / Opus' : 'No supported encoder pair');
    }).catch(() => { if (current) setCodecs('Codec probe failed'); });
    return () => { current = false; };
  }, [source]);

  // The tab title reports the outcome while another tab is in front.
  useEffect(() => {
    const prefix = busy ? progress === null ? 'Working' : `${Math.floor(progress * 100)}%`
      : notice?.kind === 'ready' ? 'Video ready' : notice?.kind === 'failed' ? 'Video failed' : '';
    document.title = prefix ? `${prefix} · AudioMotion Studio` : 'AudioMotion Studio';
  }, [busy, progress, notice]);

  async function run(
    operation: string,
    task: (signal: AbortSignal, update: (fraction: number | null, message: string) => void) => Promise<string>,
  ) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setStatus(operation);
    setProgress(null);
    setError('');
    const started = performance.now();
    let sampledPeak = heapMiB();
    const sampler = window.setInterval(() => {
      const current = heapMiB();
      if (current !== undefined) sampledPeak = Math.max(sampledPeak ?? 0, current);
    }, 250);
    try {
      const result = await task(controller.signal, (fraction, message) => {
        setProgress(fraction);
        setStatus(message);
      });
      setStatus(result);
      setProgress(1);
    } catch (failure) {
      setStatus(controller.signal.aborted ? 'Cancelled' : 'Processing stopped');
      if (!controller.signal.aborted) setError(errorText(failure));
      setProgress(null);
    } finally {
      window.clearInterval(sampler);
      setMetrics({ operation, elapsed: (performance.now() - started) / 1000, sampledPeak });
      active.current = null;
      setBusy(false);
      void storageStatus().then(setStorage);
    }
  }

  function importAudio(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void run('Reading audio', async signal => {
      const audio = await openAudio(file);
      try {
        signal.throwIfAborted();
        await render?.dispose();
        setRender(undefined);
        setNotice(undefined);
        setCues([]);
        setDetected(undefined);
        setSource({
          file, url: URL.createObjectURL(file), duration: audio.duration, format: audio.format,
          codec: audio.track.codec ?? 'Unknown', channels: audio.track.numberOfChannels, sampleRate: audio.track.sampleRate,
        });
        return 'Audio ready';
      } finally {
        audio.input.dispose();
      }
    });
  }

  function saveCaptions(format: 'srt' | 'vtt') {
    if (!source) return;
    try {
      setError('');
      const text = serializeCaptions(cues, format, source.duration);
      const link = URL.createObjectURL(new Blob([text], { type: format === 'vtt' ? 'text/vtt' : 'text/plain;charset=utf-8' }));
      download(link, `${baseName}.${format}`);
      window.setTimeout(() => URL.revokeObjectURL(link), 1000);
    } catch (failure) {
      setError(errorText(failure));
    }
  }

  const baseName = source?.file.name.replace(/\.[^.]+$/, '') || 'audiomotion';
  const canRender = codecs.startsWith('MP4') || codecs.startsWith('WebM');
  const previewDuration = source?.duration ?? sampleDuration;
  const sceneCues = useMemo(
    () => background === 'auto' ? cues.filter(cue => validCaption(cue, previewDuration)) : [],
    [background, cues, previewDuration],
  );
  const footage = hasPublicFootage(background) ? publicFootage[background] : undefined;

  async function transcribe(audio: Source, signal: AbortSignal, update: Progress) {
    const result = await whisperProvider.transcribe(audio.file, audio.duration, language.trim().toLowerCase(), signal, update);
    setCues(result.cues);
    setDetected(result.detected);
    return result.cues;
  }

  function generateVideo() {
    if (!source) return;
    setNotice(undefined);
    void run('Preparing video', async (signal, update) => {
      try {
        return await makeVideo(source, signal, update);
      } catch (failure) {
        if (!signal.aborted) setNotice({ kind: 'failed', reason: errorText(failure) });
        throw failure;
      }
    });
  }

  async function makeVideo(source: Source, signal: AbortSignal, update: Progress) {
    await render?.dispose();
    setRender(undefined);
    let videoCues = cues;
    let speechFailed = false;
    if (background === 'auto' && matchSpeech && !cues.length) {
      try {
        videoCues = await transcribe(source, signal, update);
      } catch {
        signal.throwIfAborted();
        speechFailed = true;
      }
    }
    const matchingCues = background === 'auto' ? videoCues.filter(cue => validCaption(cue, source.duration)) : [];
    const result = await renderVideo(source.file, burn ? videoCues : [], signal, update, background, matchingCues);
    if (signal.aborted) {
      await result.dispose();
      signal.throwIfAborted();
    }
    setRender(result);
    const note = speechFailed ? 'Using rotating scenes because Whisper was unavailable' : undefined;
    const name = `${baseName}.${result.extension}`;
    download(result.link, name);
    setNotice({ kind: 'ready', name, size: result.size, note });
    return `${result.extension.toUpperCase()} ready · ${(result.size / 1048576).toFixed(2)} MiB${note ? ` · ${note}` : ''}`;
  }

  return (
    <>
      <header className="topbar">
        <div className="identity"><span className="mark" aria-hidden="true">∿</span> AudioMotion Studio</div>
        <span className="local"><span /> On-device workspace</span>
      </header>
      <main>
        <div className="intro"><h1>Audio workspace</h1><p>Import a recording, review captions, and export a video.</p></div>
        <div className="layout">
          <div className="work">
            <section className="panel" aria-labelledby="source-heading">
              <div className="section-head"><h2 id="source-heading">Source audio</h2>
                <button className="secondary" disabled={busy} onClick={() => fileInput.current?.click()}>{source ? 'Replace audio' : 'Choose audio'}</button></div>
              <input ref={fileInput} aria-label="Choose audio file" type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,.webm,.mp4" onChange={importAudio} disabled={busy} hidden />
              {source ? <>
                <p className="filename">{source.file.name}</p>
                <p className="details">{durationLabel(source.duration)} · {source.format} · {source.codec} · {source.sampleRate.toLocaleString()} Hz · {source.channels} ch · {(source.file.size / 1048576).toFixed(2)} MiB</p>
                <audio ref={player} src={source.url} controls preload="metadata" />
              </> : <div className="empty"><span className="wave" aria-hidden="true">▂▅▇▃▆▂</span><p>Choose a local recording</p><small>WAV, MP3, M4A, FLAC, Ogg or WebM, subject to browser decoding support</small></div>}
            </section>
            {source && <AudioTools key={source.url} file={source.file} baseName={baseName}
              duration={source.duration} busy={busy} storageAvailable={storage !== 'Unavailable'}
              playhead={() => player.current?.currentTime ?? 0} download={download} run={run} />}
            <section className="panel" aria-labelledby="captions-heading">
              <div className="section-head"><h2 id="captions-heading">Captions</h2><div className="actions">
                <button className="secondary" disabled={!cues.length || busy} onClick={() => saveCaptions('srt')}>SRT</button>
                <button className="secondary" disabled={!cues.length || busy} onClick={() => saveCaptions('vtt')}>VTT</button>
              </div></div>
              <div className="transcribe"><label>Speech language<input value={language} placeholder="Auto-detect" title="Enter a Whisper language name or code, such as Urdu or ur" disabled={busy} onChange={event => setLanguage(event.target.value)} /></label>
                <button disabled={!source || busy} onClick={() => source && void run('Preparing Whisper', async (signal, update) => {
                  const result = await transcribe(source, signal, update);
                  return result.length ? `${result.length} captions ready` : 'No speech captions found';
                })}>Transcribe locally</button>
              </div>
              <p className="details">Leave the language blank to detect it on this device, or enter a name or code. The first run can download model assets.</p>
              {detected && <p className="details" data-testid="detected-language">{detected.confident
                ? `Detected language: ${languageName(detected.code)}. If that is wrong, enter the language and transcribe again.`
                : `Language unclear. Transcribed as ${languageName(detected.code)}. Enter the language and transcribe again if that is wrong.`}</p>}
              {source && <button className="secondary" disabled={busy} onClick={() => {
                const start = Math.min(player.current?.currentTime ?? 0, Math.max(0, source.duration - 0.1));
                setCues([...cues, { start, end: Math.min(start + 3, source.duration), text: '' }]);
              }}>Add caption</button>}
              {source && cues.map((cue, index) => {
                const update = (patch: Partial<Caption>) => setCues(previous => previous.map((item, i) => i === index ? { ...item, ...patch } : item));
                return <fieldset className="cue" key={index} disabled={busy} aria-invalid={!validCaption(cue, source.duration)}>
                  <legend>Caption {index + 1}</legend>
                  <div className="actions">
                    <label>Start (s)<input type="number" min="0" step="0.001" value={Number.isFinite(cue.start) ? cue.start : ''} onChange={event => update({ start: event.target.valueAsNumber })} /></label>
                    <label>End (s)<input type="number" min="0" step="0.001" value={Number.isFinite(cue.end) ? cue.end : ''} onChange={event => update({ end: event.target.valueAsNumber })} /></label>
                    <button className="secondary" onClick={() => { if (player.current && Number.isFinite(cue.start)) player.current.currentTime = cue.start; }}>Seek</button>
                    <button className="secondary" onClick={() => setCues(cues.filter((_, i) => i !== index))}>Remove</button>
                  </div>
                  <textarea aria-label={`Caption ${index + 1} text`} dir="auto" value={cue.text} onChange={event => update({ text: event.target.value })} />
                </fieldset>;
              })}
            </section>
          </div>
          <aside className="work">
            <section className="panel" aria-labelledby="export-heading">
              <h2 id="export-heading">Video export</h2>
              {render ? <video src={render.link} controls preload="metadata" />
                : isSceneStyle(background) ? <ScenePreview style={background} duration={previewDuration} cues={sceneCues} paused={busy} />
                : <div className="poster" aria-label="Video preview"><span aria-hidden="true">∿</span></div>}
              <div className="video-options">
                <label>Visual style
                  <select value={background} disabled={busy} onChange={event => setBackground(event.target.value as BackgroundStyle)}>
                    {backgroundOptions.map(option => <option value={option.value} key={option.value}>{option.label}</option>)}
                  </select>
                </label>
                {background === 'auto' && <>
                  <p className="details">Scenes change over time and use theme words from any available captions.</p>
                  {!cues.length && <label className="check"><input type="checkbox" checked={matchSpeech} disabled={busy}
                    onChange={event => setMatchSpeech(event.target.checked)} />
                    Match speech with local Whisper
                  </label>}
                </>}
                {background === 'ai-landscape' && <p className="details">An AI-generated landscape with a slow pan and zoom.</p>}
                {footage && <p className="details"><a href={footage.source} target="_blank" rel="noreferrer">{footage.credit}</a> · Loops with your audio</p>}
              </div>
              <label className="check"><input type="checkbox" checked={burn} disabled={busy} onChange={event => setBurn(event.target.checked)} /> Show captions in video</label>
              <button className="wide" disabled={!source || busy || !canRender || storage === 'Unavailable'} onClick={generateVideo}>Generate video</button>
              {render && <button className="secondary wide" onClick={() => download(render.link, `${baseName}.${render.extension}`)}>Download {render.extension.toUpperCase()}</button>}
              {render && <p className="details save-note">The finished video was sent to your browser's download folder, usually Downloads. This preview is a temporary copy that goes away when you close the page.</p>}
            </section>
            <section className="panel" aria-labelledby="status-heading">
              <h2 id="status-heading">Processing</h2>
              <p role="status">{status}</p>
              {busy && <><progress aria-label="Processing progress" max="1" value={progress ?? undefined} /><button className="secondary wide" onClick={() => { active.current?.abort(); setStatus('Cancelling…'); }}>Cancel</button></>}
              {error && <p role="alert" className="error">{error}</p>}
              <dl><dt>Secure context</dt><dd>{isSecureContext ? 'Available' : 'Unavailable'}</dd><dt>WebGPU</dt><dd>{gpu}</dd><dt>WASM</dt><dd>{typeof WebAssembly === 'object' ? 'Available' : 'Unavailable'}</dd><dt>Private storage</dt><dd>{storage}</dd><dt>Video codec</dt><dd>{codecs}</dd></dl>
              {metrics && <p className="details">{metrics.operation} · {metrics.elapsed.toFixed(2)} s · {metrics.sampledPeak === undefined ? 'JS heap metric unavailable' : `sampled JS heap peak ${metrics.sampledPeak.toFixed(1)} MiB`}</p>}
              <button className="secondary wide" disabled={busy || storage === 'Unavailable'} onClick={() => void run('Clearing temporary files', async () => {
                await render?.dispose();
                setRender(undefined);
                setNotice(undefined);
                await clearScratch();
                return 'Temporary video files cleared';
              })}>Clear temporary video files</button>
            </section>
          </aside>
        </div>
      </main>
      {notice && <section className={`notice ${notice.kind}`} aria-label="Video result">
        <div>
          <strong>{notice.kind === 'ready' ? 'Your video is finished' : 'The video was not created'}</strong>
          {notice.kind === 'ready' ? <>
            <p>Sent to your browser's download folder, usually Downloads, as <b>{notice.name}</b> ({(notice.size / 1048576).toFixed(2)} MiB).</p>
            <p>If it is not there, use the Download button under Video export.</p>
            {notice.note && <p>{notice.note}</p>}
          </> : <p>{notice.reason}</p>}
        </div>
        <button className="secondary" onClick={() => setNotice(undefined)}>Dismiss</button>
      </section>}
      <footer className="footer">made with love by Talal</footer>
    </>
  );
}

