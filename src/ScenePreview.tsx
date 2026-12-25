import { useEffect, useRef } from 'react';
import type { Caption } from './captions/captions';
import type { SceneStyle } from './media/background-options';
import { frameRate, height, width } from './media/painter';
import { prepareBackground } from './media/video-background';

type Props = { style: SceneStyle; duration: number; cues: readonly Caption[]; paused: boolean };

/** Plays the chosen scene with the same drawing code, size and frame rate as the export. */
export function ScenePreview({ style, duration, cues, paused }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef(0);

  useEffect(() => { frame.current = 0; }, [style, duration]);
  useEffect(() => {
    const context = canvas.current?.getContext('2d', { alpha: false });
    if (!context || paused) return;
    const controller = new AbortController();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const frames = Math.max(1, Math.ceil(duration * frameRate));
    let timer: number | undefined;
    void prepareBackground(style, context, duration, cues, controller.signal).then(background => {
      if (controller.signal.aborted) return;
      const draw = () => void background.draw((frame.current % frames) / frameRate, 0);
      const start = () => {
        window.clearInterval(timer);
        draw();
        if (!reducedMotion.matches) timer = window.setInterval(() => { frame.current++; draw(); }, 1000 / frameRate);
      };
      reducedMotion.addEventListener('change', start, { signal: controller.signal });
      start();
    }).catch(console.error);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [style, duration, cues, paused]);

  return <canvas ref={canvas} className="scene-preview" width={width} height={height} role="img" aria-label="Scene preview" />;
}
