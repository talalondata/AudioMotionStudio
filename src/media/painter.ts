import type { Caption } from '../captions/captions';

export const width = 960;
export const height = 540;
export const frameRate = 12;

export function makeCaptionPainter(context: CanvasRenderingContext2D, captions: Caption[]) {
  const sorted = [...captions].sort((a, b) => a.start - b.start);
  let next = 0;
  let visible: Caption[] = [];
  return (time: number) => {
    while (next < sorted.length && sorted[next].start <= time) visible.push(sorted[next++]);
    visible = visible.filter(cue => cue.end > time);

    context.font = '600 27px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const lines = visible.flatMap(cue => wrap(context, cue.text));
    if (lines.length === 0) return;
    const rows = lines.slice(0, 5);
    if (lines.length > rows.length) rows[4] = rows[4].slice(0, -1) + '…';
    const top = height - 40 - rows.length * 37;
    context.fillStyle = '#09121be8';
    context.fillRect(52, top - 10, width - 104, rows.length * 37 + 20);
    context.fillStyle = '#ffffff';
    rows.forEach((line, i) => context.fillText(line, width / 2, top + i * 37 + 18, width - 140));
  };
}

function wrap(context: CanvasRenderingContext2D, text: string) {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && context.measureText(candidate).width > width - 140) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}
