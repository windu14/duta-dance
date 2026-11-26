import type { MusicTrack } from '../types/game';

export const BUILTIN_TRACKS: MusicTrack[] = [
  {
    id: 'builtin:mochi-bounce',
    builtinId: 'mochi-bounce',
    title: 'Mochi Bounce',
    subtitle: 'Synth Pop Imut · Bawaan Studio',
    source: 'builtin',
    ext: 'SYNTH',
    bpmHint: 118,
  },
  {
    id: 'builtin:boba-twilight',
    builtinId: 'boba-twilight',
    title: 'Boba Twilight',
    subtitle: 'Future Funk Santai · Bawaan Studio',
    source: 'builtin',
    ext: 'SYNTH',
    bpmHint: 126,
  },
  {
    id: 'builtin:sugar-rush',
    builtinId: 'sugar-rush',
    title: 'Sugar Rush',
    subtitle: 'Arcade Dance Cepat · Bawaan Studio',
    source: 'builtin',
    ext: 'SYNTH',
    bpmHint: 138,
  },
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function scheduleKick(ctx: BaseAudioContext, dest: AudioNode, time: number, gainVal = 0.72) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(145, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

  gain.gain.setValueAtTime(gainVal, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.24);
}

function scheduleSnare(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  time: number,
  gainVal = 0.34,
) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1850, time);
  filter.Q.setValueAtTime(0.9, time);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(gainVal, time);
  nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);

  noise.connect(filter);
  filter.connect(nGain);
  nGain.connect(dest);
  noise.start(time);
  noise.stop(time + 0.17);

  const tone = ctx.createOscillator();
  const tGain = ctx.createGain();
  tone.type = 'triangle';
  tone.frequency.setValueAtTime(190, time);
  tone.frequency.exponentialRampToValueAtTime(110, time + 0.08);
  tGain.gain.setValueAtTime(gainVal * 0.65, time);
  tGain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);

  tone.connect(tGain);
  tGain.connect(dest);
  tone.start(time);
  tone.stop(time + 0.1);
}

function scheduleHat(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  time: number,
  open = false,
) {
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.setValueAtTime(6800, time);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(open ? 0.14 : 0.09, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + (open ? 0.14 : 0.045));

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  noise.start(time);
  noise.stop(time + (open ? 0.15 : 0.05));
}

function scheduleBass(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  midi: number,
  dur: number,
  type: OscillatorType = 'triangle',
) {
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(midiToFreq(midi), time);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(620, time);
  filter.frequency.exponentialRampToValueAtTime(220, time + dur);

  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(0.32, time + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + dur + 0.02);
}

function scheduleChord(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  notes: number[],
  dur: number,
  bright = false,
) {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(bright ? 2800 : 1850, time);
  filter.frequency.exponentialRampToValueAtTime(900, time + dur);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, time);
  master.gain.linearRampToValueAtTime(0.14, time + 0.02);
  master.gain.exponentialRampToValueAtTime(0.001, time + dur);

  filter.connect(master);
  master.connect(dest);

  for (const m of notes) {
    const osc = ctx.createOscillator();
    osc.type = bright ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(midiToFreq(m), time);
    osc.connect(filter);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }
}

function scheduleLead(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  midi: number,
  dur: number,
  type: OscillatorType = 'sine',
  vol = 0.22,
) {
  const osc = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const gain = ctx.createGain();

  const freq = midiToFreq(midi);
  osc.type = type;
  osc.frequency.setValueAtTime(freq, time);
  osc2.type = 'triangle';
  osc2.frequency.setValueAtTime(freq * 1.003, time);

  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(vol, time + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

  osc.connect(gain);
  osc2.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc2.start(time);
  osc.stop(time + dur + 0.02);
  osc2.stop(time + dur + 0.02);
}

export async function renderBuiltinTrackBuffer(builtinId: string): Promise<AudioBuffer> {
  const sampleRate = 44100;

  let bpm = 118;
  let bars = 22;
  let chordProg: number[][] = [];
  let bassRoots: number[] = [];
  let melodyPattern: Array<{ step: number; midi: number; durSteps: number }> = [];
  let brightLead = false;

  if (builtinId === 'mochi-bounce') {
    bpm = 118;
    bars = 22; // ~44.7s
    chordProg = [
      [60, 64, 67, 71], // Cmaj7
      [57, 60, 64, 67], // Am7
      [65, 69, 72, 76], // Fmaj7
      [67, 71, 74, 77], // G7
    ];
    bassRoots = [36, 33, 41, 43];
    melodyPattern = [
      { step: 0, midi: 76, durSteps: 2 },
      { step: 2, midi: 79, durSteps: 2 },
      { step: 4, midi: 81, durSteps: 2 },
      { step: 6, midi: 79, durSteps: 2 },
      { step: 8, midi: 76, durSteps: 2 },
      { step: 10, midi: 74, durSteps: 2 },
      { step: 12, midi: 72, durSteps: 4 },
    ];
  } else if (builtinId === 'boba-twilight') {
    bpm = 126;
    bars = 24; // ~45.7s
    chordProg = [
      [62, 65, 69, 72], // Dm7
      [67, 71, 74, 77], // G7
      [60, 64, 67, 71], // Cmaj7
      [57, 60, 64, 69], // Am9
    ];
    bassRoots = [38, 43, 36, 33];
    melodyPattern = [
      { step: 0, midi: 77, durSteps: 2 },
      { step: 3, midi: 76, durSteps: 2 },
      { step: 6, midi: 74, durSteps: 2 },
      { step: 8, midi: 79, durSteps: 3 },
      { step: 11, midi: 77, durSteps: 2 },
      { step: 14, midi: 72, durSteps: 2 },
    ];
  } else {
    bpm = 138;
    bars = 26; // ~45.2s
    brightLead = true;
    chordProg = [
      [64, 68, 71, 75], // Emaj7
      [61, 64, 68, 71], // C#m7
      [69, 73, 76, 80], // Amaj7
      [71, 75, 78, 81], // B7
    ];
    bassRoots = [40, 37, 45, 47];
    melodyPattern = [
      { step: 0, midi: 80, durSteps: 1.5 },
      { step: 2, midi: 83, durSteps: 1.5 },
      { step: 4, midi: 85, durSteps: 2 },
      { step: 6, midi: 83, durSteps: 1.5 },
      { step: 8, midi: 80, durSteps: 1.5 },
      { step: 10, midi: 78, durSteps: 2 },
      { step: 12, midi: 76, durSteps: 2 },
      { step: 14, midi: 78, durSteps: 2 },
    ];
  }

  const beatSec = 60 / bpm;
  const stepSec = beatSec / 4; // 16th note
  const barSec = beatSec * 4;
  const leadIn = 1.6;
  const totalDuration = leadIn + bars * barSec + 1.2;

  const ctx = new OfflineAudioContext(2, Math.ceil(totalDuration * sampleRate), sampleRate);

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-12, 0);
  compressor.ratio.setValueAtTime(3.5, 0);
  compressor.connect(ctx.destination);

  // Noise buffer for drums
  const noiseBuf = ctx.createBuffer(1, sampleRate * 0.3, sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < nd.length; i++) {
    nd[i] = Math.random() * 2 - 1;
  }

  for (let bar = 0; bar < bars; bar++) {
    const barStart = leadIn + bar * barSec;
    const chord = chordProg[bar % chordProg.length];
    const root = bassRoots[bar % bassRoots.length];
    const isIntro = bar < 2;
    const isChorus = bar >= 6 && bar < bars - 2;

    // Drums
    for (let step = 0; step < 16; step++) {
      const t = barStart + step * stepSec;
      if (step % 4 === 0) {
        scheduleKick(ctx, compressor, t, isIntro ? 0.55 : 0.78);
      }
      if (!isIntro && (step === 4 || step === 12)) {
        scheduleSnare(ctx, compressor, noiseBuf, t, isChorus ? 0.38 : 0.28);
      }
      if (step % 2 === 1) {
        scheduleHat(ctx, compressor, noiseBuf, t, step === 14 && isChorus);
      } else if (isChorus && step % 4 === 2) {
        scheduleHat(ctx, compressor, noiseBuf, t, false);
      }
    }

    // Bassline
    for (let step = 0; step < 16; step += 2) {
      const t = barStart + step * stepSec;
      const octaveJump = step % 4 === 2 ? 12 : 0;
      if (!isIntro || step % 4 === 0) {
        scheduleBass(
          ctx,
          compressor,
          t,
          root + octaveJump,
          stepSec * 1.7,
          brightLead ? 'sawtooth' : 'triangle',
        );
      }
    }

    // Chords on beat 1 and syncopated beat 2.5 / 3
    scheduleChord(ctx, compressor, barStart, chord, beatSec * 1.4, brightLead);
    if (!isIntro) {
      scheduleChord(ctx, compressor, barStart + beatSec * 2.5, chord, beatSec * 1.1, brightLead);
    }

    // Lead melody (alternating octave lift on chorus)
    if (bar >= 2) {
      const transpose = isChorus && bar % 2 === 1 ? 2 : 0;
      for (const note of melodyPattern) {
        if (!isChorus && note.step >= 12) continue;
        const t = barStart + note.step * stepSec;
        scheduleLead(
          ctx,
          compressor,
          t,
          note.midi + transpose,
          note.durSteps * stepSec * 0.95,
          brightLead ? 'square' : 'sine',
          isChorus ? 0.22 : 0.16,
        );
      }
    }
  }

  return ctx.startRendering();
}

