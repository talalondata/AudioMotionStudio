import { describe, expect, it } from 'vitest';
import { planScenes, sceneAt } from './scene-plan';

describe('automatic video scenes', () => {
  it('cycles on-device scenes when there are no captions', () => {
    expect(planScenes(30, [])).toEqual(['mountains', 'ocean', 'forest', 'abstract']);
  });

  it('uses scene words only in the windows where they are spoken', () => {
    const cues = [
      { start: 0, end: 2, text: 'We drove to the beach by the ocean.' },
      { start: 9, end: 11, text: 'El bosque está tranquilo.' },
      { start: 12, end: 14, text: 'Shade from the trees.' },
      { start: 18, end: 20, text: 'Talking about mountain hiking.' },
    ];
    expect(planScenes(25, cues)).toEqual(['ocean', 'forest', 'mountains']);
  });

  it('dissolves between different scenes at a window boundary', () => {
    const plan = planScenes(20, []);
    expect(sceneAt(plan, 9)).toEqual({ scene: 'ocean', previous: 'mountains', alpha: 0 });
    expect(sceneAt(plan, 9.35).alpha).toBeCloseTo(0.5);
    expect(sceneAt(plan, 10).alpha).toBe(1);
  });
});