export interface Caption {
  start: number;
  end: number;
  text: string;
}

export function validCaption(cue: Caption, duration: number) {
  return Number.isFinite(cue.start) && Number.isFinite(cue.end)
    && cue.start >= 0 && cue.end <= duration
    && Math.round(cue.start * 1000) < Math.round(cue.end * 1000)
    && Boolean(cue.text.trim());
}

function clock(time: number, format: 'srt' | 'vtt') {
  const ms = Math.round(time * 1000);
  const parts = [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60];
  return parts.map(part => String(part).padStart(2, '0')).join(':')
    + (format === 'srt' ? ',' : '.') + String(ms % 1000).padStart(3, '0');
}

export function serializeCaptions(cues: Caption[], format: 'srt' | 'vtt', duration: number) {
  if (!cues.every(cue => validCaption(cue, duration))) throw new Error('Correct the highlighted captions before exporting.');
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  const blocks = sorted.map((cue, index) => {
    const clean = cue.text.trim().split(/\r?\n/).filter(line => line.trim()).join('\n');
    const escaped = clean.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const text = format === 'vtt' ? escaped : clean;
    return (format === 'srt' ? `${index + 1}\n` : '')
      + `${clock(cue.start, format)} --> ${clock(cue.end, format)}\n${text}`;
  });
  return (format === 'vtt' ? 'WEBVTT\n\n' : '') + blocks.join('\n\n') + '\n';
}
