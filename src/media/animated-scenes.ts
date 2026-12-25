export type AnimatedScene = 'mountains' | 'forest' | 'ocean' | 'abstract';

type Frame = (time: number, energy: number) => void;
type Ridge = { path: Path2D; color: string; drift: number };
const tau = 2 * Math.PI;

function repeatable(seed: number) {
  const value = Math.sin(seed * 127.1 + 31.7) * 43758.5453;
  return value - Math.floor(value);
}

export function makeAnimatedScenes(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
): (scene: AnimatedScene, time: number, energy: number) => void {
  function backdrop(stops: string[], end = height) {
    const paint = context.createLinearGradient(0, 0, 0, end);
    stops.forEach((color, index) => paint.addColorStop(index / (stops.length - 1), color));
    return paint;
  }

  function fill(paint: CanvasGradient | string) {
    context.fillStyle = paint;
    context.fillRect(0, 0, width, height);
  }

  function ellipse(x: number, y: number, rx: number, ry: number, color: string) {
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, tau);
    context.fill();
  }

  function light(x: number, y: number, radius: number, color: string) {
    const glow = context.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, color);
    // Fade the same hue out; 'transparent' is black and leaves a dark ring.
    glow.addColorStop(1, `${color.slice(0, 7)}00`);
    context.fillStyle = glow;
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function makeRidge(base: number, amplitude: number, waves: number, seed: number): Path2D {
    const path = new Path2D();
    const samples = 132;
    for (let i = 0; i <= samples; i++) {
      const x = (i / samples * 1.24 - 0.12) * width;
      const phase = x / width * waves + seed;
      const silhouette = Math.sin(phase) * 0.54 + Math.sin(phase * 2.17) * 0.24
        + Math.sin(phase * 4.77 + seed) * 0.11 + Math.sin(phase * 10.11) * 0.045;
      path.lineTo(x, (base - amplitude * silhouette) * height);
    }
    path.lineTo(width * 1.12, height);
    path.lineTo(-width * 0.12, height);
    path.closePath();
    return path;
  }

  function drawRidges(ridges: Ridge[], time: number) {
    for (const { path, color, drift } of ridges) {
      context.save();
      context.translate(Math.sin(time * 0.15) * width * drift, 0);
      context.fillStyle = color;
      context.fill(path);
      context.restore();
    }
  }

  const mountainSky = backdrop(['#182948', '#516f91', '#dfa8a0', '#ffe0b2']);
  const mountainRidges = [
    { path: makeRidge(0.58, 0.3, 12, 2), color: '#8597af', drift: 0.007 },
    { path: makeRidge(0.66, 0.25, 9.5, 8), color: '#627591', drift: 0.011 },
    { path: makeRidge(0.79, 0.23, 7, 5), color: '#39586e', drift: 0.02 },
    { path: makeRidge(0.97, 0.25, 6, 2.2), color: '#193743', drift: 0.035 },
  ];
  const cloudBands = Array.from({ length: 14 }, (_, i) => ({
    x: repeatable(i + 12),
    y: 0.19 + repeatable(i + 66) * 0.3,
    width: 0.045 + repeatable(i + 74) * 0.16,
    height: 0.003 + repeatable(i + 104) * 0.011,
    speed: 0.002 + repeatable(i + 220) * 0.004,
  }));

  const mountains: Frame = time => {
    fill(mountainSky);
    const sunX = (0.69 + 0.018 * Math.sin(time * 0.065)) * width;
    const sunY = (0.38 + 0.02 * Math.cos(time * 0.085)) * height;
    light(sunX, sunY, height * 0.35, '#ffe0aa99');
    ellipse(sunX, sunY, height * 0.06, height * 0.06, '#fff1c3');
    for (const cloud of cloudBands) {
      const x = ((cloud.x + time * cloud.speed) % 1.4 - 0.2) * width;
      ellipse(x, cloud.y * height, cloud.width * width, cloud.height * height, '#f7dab93d');
    }
    drawRidges(mountainRidges, time);
  };

  const forestSky = backdrop(['#102d35', '#23635e', '#9cc28e', '#dae1ab'], height * 0.81);
  const forestRidges = [
    { path: makeRidge(0.56, 0.17, 10, 11), color: '#759887', drift: 0.005 },
    { path: makeRidge(0.68, 0.21, 8.5, 28), color: '#4c7e6f', drift: 0.01 },
  ];
  const grove = ['#4c8373', '#2e6256', '#1c4842', '#102e2e'].map((color, layer) => {
    const path = new Path2D();
    const trees = 39 - layer * 5;
    for (let i = 0; i < trees; i++) {
      const seed = layer * 101 + i;
      const x = (i / (trees - 1) * 1.2 - 0.1 + 0.03 * repeatable(seed + 7)) * width;
      const floor = (0.66 + 0.1 * layer + 0.08 * repeatable(seed + 19)) * height;
      const treeHeight = (0.11 + 0.048 * layer + 0.13 * repeatable(seed + 99)) * height;
      const radius = treeHeight * (0.16 + 0.08 * repeatable(seed + 42));
      path.moveTo(x, floor - treeHeight);
      for (let branch = 1; branch <= 4; branch++) {
        const extent = radius * branch / 4;
        const y = floor - treeHeight * (1 - branch * 0.21);
        path.lineTo(x - extent, y);
        path.lineTo(x - extent * 0.62, y - treeHeight * 0.015);
      }
      path.lineTo(x - radius * 0.12, height);
      path.lineTo(x + radius * 0.12, height);
      for (let branch = 4; branch >= 1; branch--) {
        const extent = radius * branch / 4;
        const y = floor - treeHeight * (1 - branch * 0.21);
        path.lineTo(x + extent * 0.62, y - treeHeight * 0.015);
        path.lineTo(x + extent, y);
      }
      path.closePath();
    }
    return { color, path, drift: layer * 0.007 };
  });
  const forestFloor = { path: makeRidge(1.01, 0.13, 7, 9), color: '#102e2e', drift: 0.02 };
  const motes = Array.from({ length: 21 }, (_, i) => ({
    x: repeatable(i + 207), y: repeatable(i + 339), phase: tau * repeatable(i + 501),
  }));

  const forest: Frame = time => {
    fill(forestSky);
    light(width * (0.62 + Math.sin(time * 0.14) * 0.08), height * 0.45, height * 0.43, '#f6e0a980');
    drawRidges(forestRidges, time);
    drawRidges(grove, time);
    drawRidges([forestFloor], time);
    for (const { x, y, phase } of motes) {
      const px = (x + 0.025 * Math.sin(time * 0.5 + phase)) * width;
      const py = (0.34 + y * 0.58 + 0.024 * Math.cos(time * 0.6 + phase)) * height;
      const opacity = 0.13 + 0.24 * (0.5 + 0.5 * Math.sin(time + phase));
      ellipse(px, py, height * 0.0026, height * 0.0026, `rgba(226, 243, 179, ${opacity})`);
    }
  };

  const oceanSky = backdrop(['#173c66', '#6e8fb6', '#ffc3a2'], height * 0.57);
  const oceanWater = backdrop(['#547c9b', '#205f77', '#123745'], height);
  const rippleBands = Array.from({ length: 36 }, (_, i) => ({
    depth: (i + 3) / 39,
    phase: tau * repeatable(i + 299),
    scatter: repeatable(i + 327),
  }));

  const ocean: Frame = time => {
    const horizon = height * 0.54;
    const sunX = (0.64 + Math.sin(time * 0.055) * 0.03) * width;
    fill(oceanSky);
    light(sunX, horizon * 0.82, height * 0.37, '#ffce8eaa');
    ellipse(sunX, horizon * 0.82, height * 0.057, height * 0.057, '#fff0c1');
    context.fillStyle = oceanWater;
    context.fillRect(0, horizon, width, height - horizon);
    for (const { depth, phase, scatter } of rippleBands) {
      const y = horizon + depth * depth * (height - horizon);
      const drift = Math.sin(time * (1.12 + depth * 0.3) + phase);
      const spread = width * (0.009 + depth * 0.116);
      const center = sunX + drift * spread * 0.9;
      context.lineWidth = Math.max(0.5, height * (0.0008 + depth * 0.0022));
      context.strokeStyle = `rgba(255, 214, 166, ${0.15 + scatter * 0.4})`;
      context.beginPath();
      context.moveTo(center - spread * scatter, y);
      context.lineTo(center + spread, y);
      context.stroke();
      context.strokeStyle = `rgba(155, 228, 230, ${0.06 + scatter * 0.24})`;
      context.beginPath();
      const crest = horizon + (y - horizon) * 0.98;
      context.moveTo(0, crest);
      context.bezierCurveTo(width * 0.3, crest + drift * depth * height * 0.012,
        width * 0.71, crest - drift * depth * height * 0.014, width, crest + depth * height * 0.009);
      context.stroke();
    }
  };

  const abstractSky = backdrop(['#111431', '#152a49', '#132c3d', '#101a32']);
  const ribbonPaint = context.createLinearGradient(0, 0, width, 0);
  ribbonPaint.addColorStop(0, '#4f90ce00');
  ribbonPaint.addColorStop(0.21, '#598fd4bf');
  ribbonPaint.addColorStop(0.56, '#6be8d6f0');
  ribbonPaint.addColorStop(0.83, '#bb90f5bc');
  ribbonPaint.addColorStop(1, '#bb90f500');

  const abstract: Frame = (time, energy) => {
    fill(abstractSky);
    light(width * (0.36 + Math.sin(time * 0.28) * 0.13), height * 0.54, height * 0.72, '#476bb666');
    light(width * (0.67 + Math.cos(time * 0.22) * 0.12), height * 0.46, height * 0.62, '#5cba9b55');
    const amplitude = 0.08 + energy * 0.12;
    context.strokeStyle = ribbonPaint;
    for (let line = 0; line < 17; line++) {
      context.beginPath();
      context.lineWidth = 0.65 + (line % 4) * 0.4;
      context.save();
      context.globalAlpha *= 0.36 + (line % 5) * 0.095;
      for (let point = 0; point <= 72; point++) {
        const x = point / 72;
        const wave = Math.sin(x * 6.8 + line * 0.17 - time * 0.8)
          + Math.sin(x * 12.3 - line * 0.09 + time * 0.68) * 0.49;
        context.lineTo(x * width, (0.52 + (line - 8) * 0.013 + amplitude * wave * Math.sin(x * Math.PI)) * height);
      }
      context.stroke();
      context.restore();
    }
    for (const { x, y, phase } of motes) {
      const px = (x + 0.02 * Math.sin(time * 0.43 + phase)) * width;
      const py = (0.15 + y * 0.72 + 0.02 * Math.cos(time * 0.48 + phase)) * height;
      ellipse(px, py, 1 + 0.85 * (1 + Math.sin(phase + time)), 1, '#a7e7e577');
    }
  };

  const vignette = context.createRadialGradient(width * 0.5, height * 0.44, height * 0.3,
    width * 0.5, height * 0.44, width * 0.66);
  vignette.addColorStop(0, '#07162700');
  vignette.addColorStop(1, '#071627a6');
  const scenes: Record<AnimatedScene, Frame> = { mountains, forest, ocean, abstract };

  return (scene, time, energy) => {
    context.save();
    scenes[scene](time, energy);
    fill(vignette);
    context.restore();
  };
}