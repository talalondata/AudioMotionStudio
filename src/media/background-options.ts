import type { AnimatedScene } from './animated-scenes';

export const backgroundOptions = [
  { value: 'auto', label: 'Automatic scenes' },
  { value: 'mountains', label: 'Animated mountains' },
  { value: 'forest', label: 'Animated forest' },
  { value: 'ocean', label: 'Animated ocean' },
  { value: 'abstract', label: 'Abstract motion' },
  { value: 'ai-landscape', label: 'AI alpine lake' },
  { value: 'ai-swans', label: 'AI swans (public clip)' },
  { value: 'beach', label: 'Cloudy beach (public clip)' },
  { value: 'static', label: 'Static background' },
] as const;

export type BackgroundStyle = typeof backgroundOptions[number]['value'];

export type SceneStyle = 'auto' | AnimatedScene;

export function isSceneStyle(style: BackgroundStyle): style is SceneStyle {
  return style === 'auto' || style === 'mountains' || style === 'forest' || style === 'ocean' || style === 'abstract';
}

export const publicFootage = {
  'ai-swans': {
    file: 'late-afternoon-swans.webm',
    credit: 'Late Afternoon Swans by VulcanSphere · CC0 1.0',
    source: 'https://commons.wikimedia.org/wiki/File:Late_Afternoon_Swans_(CogVideoX).webm',
  },
  beach: {
    file: 'cloudy-beach.webm',
    credit: 'Cloudy Beach by Dgao0204 · CC0 1.0',
    source: 'https://commons.wikimedia.org/wiki/File:Cloudy_Beach.webm',
  },
} as const;

export function hasPublicFootage(style: BackgroundStyle): style is keyof typeof publicFootage {
  return style === 'beach' || style === 'ai-swans';
}