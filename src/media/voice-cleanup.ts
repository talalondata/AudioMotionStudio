export type VoiceCleanup = 'off' | 'noise' | 'voice';

function lowPass(sampleRate: number, frequency: number) {
  const coefficient = 1 - Math.exp(-2 * Math.PI * frequency / sampleRate);
  let previous = 0;
  return (sample: number) => {
    previous += coefficient * (sample - previous);
    return previous;
  };
}

function timeCoefficient(sampleRate: number, seconds: number) {
  return 1 - Math.exp(-1 / (sampleRate * seconds));
}

function noiseGate(sampleRate: number) {
  const attack = timeCoefficient(sampleRate, 0.003);
  const release = timeCoefficient(sampleRate, 0.065);
  const rise = timeCoefficient(sampleRate, 1.5);
  const fall = timeCoefficient(sampleRate, 0.04);
  let envelope = 0;
  let floor = 0.002;
  let gain = 0.15;

  return (sample: number) => {
    const level = Math.abs(sample);
    envelope += (level - envelope) * (level > envelope ? attack : release);
    // Limit how much sustained speech can raise the estimated noise floor.
    floor += (Math.min(envelope, 0.012) - floor) * (envelope > floor ? rise : fall);
    const threshold = Math.max(0.002, floor * 2.2);
    const ratio = envelope / threshold;
    const target = Math.max(0.15, 1 - 1 / Math.max(1, ratio * ratio));
    gain += (target - gain) * (target > gain ? attack : release);
    return sample * gain;
  };
}

/** Keep filter and gain history across decoded samples within each export. */
export function createVoiceCleanup(sampleRate: number, mode: Exclude<VoiceCleanup, 'off'>) {
  const removeRumble = lowPass(sampleRate, mode === 'voice' ? 90 : 45);
  const lowBand = lowPass(sampleRate, 300);
  const upperBand = lowPass(sampleRate, 3400);
  const reduceLow = noiseGate(sampleRate);
  const reduceMid = noiseGate(sampleRate);
  const reduceHigh = noiseGate(sampleRate);
  const tameHigh = lowPass(sampleRate, 6500);

  return (pcm: Float32Array) => {
    for (let frame = 0; frame < pcm.length; frame++) {
      const input = pcm[frame];
      const signal = input - removeRumble(input);
      const low = lowBand(signal);
      const lowAndMid = upperBand(signal);
      let cleaned = reduceLow(low) + reduceMid(lowAndMid - low) + reduceHigh(signal - lowAndMid);
      if (mode === 'voice') {
        cleaned = tameHigh(cleaned);
        // Smoothly level loud peaks and give quiet speech a small presence boost.
        cleaned = 0.92 * Math.tanh(cleaned * 1.55);
      }
      pcm[frame] = cleaned;
    }
  };
}