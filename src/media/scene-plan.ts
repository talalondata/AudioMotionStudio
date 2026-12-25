import type { Caption } from '../captions/captions';
import type { AnimatedScene } from './animated-scenes';

const sceneDuration = 9;
const crossfadeDuration = 0.7;
const rotation: readonly AnimatedScene[] = ['mountains', 'ocean', 'forest', 'abstract'];

const keywords: Record<AnimatedScene, ReadonlySet<string>> = {
  mountains: new Set(['mountain', 'mountains', 'hiking', 'alpine', 'snow', 'montaña', 'montañas', 'پہاڑ', 'برف']),
  ocean: new Set(['ocean', 'sea', 'beach', 'coast', 'waves', 'island', 'playa', 'océano', 'mar', 'سمندر', 'ساحل']),
  forest: new Set(['forest', 'woods', 'trees', 'garden', 'jungle', 'bosque', 'árboles', 'جنگل', 'درخت']),
  abstract: new Set(['technology', 'science', 'digital', 'data', 'computer', 'tecnología', 'ciencia', 'ٹیکنالوجی']),
};

export function planScenes(duration: number, cues: readonly Caption[]): AnimatedScene[] {
  const count = Math.max(1, Math.ceil(duration / sceneDuration));
  const scores = rotation.map(() => new Uint32Array(count));
  for (const cue of cues) {
    if (!Number.isFinite(cue.start) || !Number.isFinite(cue.end) || cue.end <= cue.start) continue;
    const first = Math.max(0, Math.floor(cue.start / sceneDuration));
    const last = Math.min(count - 1, Math.ceil(cue.end / sceneDuration) - 1);
    const words = cue.text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];
    for (const [index, scene] of rotation.entries()) {
      const matches = words.filter(word => keywords[scene].has(word)).length;
      if (matches === 0) continue;
      for (let window = first; window <= last; window++) scores[index][window] += matches;
    }
  }
  return Array.from({ length: count }, (_, window) => {
    let best = window % rotation.length;
    for (let index = 0; index < rotation.length; index++) {
      if (scores[index][window] > scores[best][window]) best = index;
    }
    return rotation[best];
  });
}

export function sceneAt(plan: readonly AnimatedScene[], time: number) {
  const index = Math.min(plan.length - 1, Math.floor(Math.max(0, time) / sceneDuration));
  const scene = plan[index];
  const previous = plan[Math.max(0, index - 1)];
  const phase = Math.max(0, (time - index * sceneDuration) / crossfadeDuration);
  const alpha = index === 0 || scene === previous ? 1 : Math.min(1, phase);
  return { scene, previous, alpha: alpha * alpha * (3 - 2 * alpha) };
}