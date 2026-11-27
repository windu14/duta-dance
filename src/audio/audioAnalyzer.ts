import type { AnalyzedChart, BeatNote, Difficulty, Lane, MusicTrack } from '../types/game';
import { renderBuiltinTrackBuffer } from './synthTracks';

export async function decodeMusicTrack(
  track: MusicTrack,
  audioCtx: AudioContext,
): Promise<AudioBuffer> {
  if (track.source === 'builtin' && track.builtinId) {
    return renderBuiltinTrackBuffer(track.builtinId);
  }

  let arrayBuffer: ArrayBuffer;
  if (track.source === 'upload' && track.file) {
    if (track.file.size === 0) {
      throw new Error('File musik kosong (0 KB). Pilih file audio yang berisi suara.');
    }
    arrayBuffer = await track.file.arrayBuffer();
  } else if (track.url) {
    const res = await fetch(track.url);
    if (!res.ok) {
      throw new Error(`Gagal memuat file musik (${res.status})`);
    }
    arrayBuffer = await res.arrayBuffer();
  } else {
    throw new Error('Sumber musik tidak valid');
  }

  if (arrayBuffer.byteLength === 0) {
    throw new Error(
      'File musik di folder public/music/ masih kosong (0 KB). Pastikan file MP3/OGG/WAV terisi audio yang valid.',
    );
  }

  try {
    return await audioCtx.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    throw new Error('File audio tidak dapat didekode. Pastikan format MP3, OGG, atau WAV valid.');
  }
}

function estimateBpmFromOnsets(onsetTimes: number[], hint?: number): number {
  if (onsetTimes.length < 6) return hint || 120;

  const histogram = new Map<number, number>();
  for (let i = 0; i < onsetTimes.length; i++) {
    for (let j = i + 1; j < Math.min(i + 8, onsetTimes.length); j++) {
      const dt = onsetTimes[j] - onsetTimes[i];
      if (dt < 0.25 || dt > 1.2) continue;
      let bpm = 60 / dt;
      while (bpm < 92) bpm *= 2;
      while (bpm > 168) bpm /= 2;
      const bucket = Math.round(bpm);
      histogram.set(bucket, (histogram.get(bucket) || 0) + 1);
    }
  }

  let bestBpm = hint || 120;
  let bestScore = -1;
  for (const [bpm, count] of histogram.entries()) {
    const score = count + (histogram.get(bpm - 1) || 0) * 0.5 + (histogram.get(bpm + 1) || 0) * 0.5;
    if (score > bestScore) {
      bestScore = score;
      bestBpm = bpm;
    }
  }
  return bestBpm;
}

export function analyzeAudioToChart(
  audioBuffer: AudioBuffer,
  difficulty: Difficulty,
  bpmHint?: number,
): AnalyzedChart {
  const sampleRate = audioBuffer.sampleRate;
  const duration = audioBuffer.duration;
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;

  // Compute 20ms frame energies
  const hopSec = 0.02;
  const hopSamples = Math.max(256, Math.floor(sampleRate * hopSec));
  const frameCount = Math.floor(ch0.length / hopSamples);
  const energies = new Float32Array(frameCount);
  const bassFlux = new Float32Array(frameCount);

  let prevLow = 0;
  for (let f = 0; f < frameCount; f++) {
    const start = f * hopSamples;
    let sumSq = 0;
    let lowSum = 0;
    for (let i = 0; i < hopSamples; i += 2) {
      const s = (ch0[start + i] + ch1[start + i]) * 0.5;
      sumSq += s * s;
      // Simple 1-pole low-pass proxy for punchy transients
      prevLow = prevLow * 0.88 + s * 0.12;
      lowSum += Math.abs(prevLow);
    }
    const count = hopSamples / 2;
    energies[f] = Math.sqrt(sumSq / count);
    bassFlux[f] = lowSum / count;
  }

  // Build 96-bar normalized waveform for UI preview
  const waveformBars = 96;
  const waveform: number[] = [];
  let maxPeak = 0.001;
  for (let b = 0; b < waveformBars; b++) {
    const from = Math.floor((b / waveformBars) * frameCount);
    const to = Math.max(from + 1, Math.floor(((b + 1) / waveformBars) * frameCount));
    let sum = 0;
    for (let k = from; k < to; k++) sum += energies[k];
    const avg = sum / (to - from);
    if (avg > maxPeak) maxPeak = avg;
    waveform.push(avg);
  }
  for (let b = 0; b < waveformBars; b++) {
    waveform[b] = Math.min(1, Math.max(0.08, waveform[b] / maxPeak));
  }

  // Find peak-energy ~10s chorus/reff section using prefix sums over energies
  const previewLenSec = Math.min(10, Math.max(3, duration * 0.5));
  const winFrames = Math.max(1, Math.min(frameCount, Math.floor(previewLenSec / hopSec)));
  let chorusStartSec = 0;
  if (frameCount > winFrames + 2) {
    const prefix = new Float64Array(frameCount + 1);
    for (let f = 0; f < frameCount; f++) {
      prefix[f + 1] = prefix[f] + energies[f];
    }
    const minF = duration > 24 ? Math.floor(frameCount * 0.15) : 0;
    const maxF = Math.max(
      minF + 1,
      Math.min(
        frameCount - winFrames - 1,
        duration > 24 ? Math.floor(frameCount * 0.82) - winFrames : frameCount - winFrames - 1,
      ),
    );
    let bestEnergySum = -1;
    let bestStartFrame = minF;
    for (let f = minF; f <= maxF; f++) {
      const sum = prefix[f + winFrames] - prefix[f];
      if (sum > bestEnergySum) {
        bestEnergySum = sum;
        bestStartFrame = f;
      }
    }
    chorusStartSec = Number(Math.max(0, Math.min(duration - 2, bestStartFrame * hopSec)).toFixed(2));
  }

  // Compute local spectral flux (energy rise)
  const flux = new Float32Array(frameCount);
  for (let f = 1; f < frameCount; f++) {
    const dE = Math.max(0, energies[f] - energies[f - 1]);
    const dB = Math.max(0, bassFlux[f] - bassFlux[f - 1]);
    flux[f] = dE * 0.72 + dB * 0.55;
  }

  // Detect raw musical peaks using adaptive local average
  const rawPeaks: Array<{ time: number; strength: number }> = [];
  const win = 16; // ~320ms context window
  for (let f = 4; f < frameCount - 4; f++) {
    let localAvg = 0;
    const from = Math.max(0, f - win);
    const to = Math.min(frameCount - 1, f + win);
    for (let k = from; k <= to; k++) localAvg += flux[k];
    localAvg /= to - from + 1;

    const threshold = localAvg * 1.65 + 0.004;
    if (
      flux[f] > threshold &&
      flux[f] >= flux[f - 1] &&
      flux[f] >= flux[f + 1] &&
      energies[f] > 0.015
    ) {
      const t = f * hopSec;
      rawPeaks.push({ time: t, strength: flux[f] / Math.max(0.01, localAvg) });
    }
  }

  const onsetTimes = rawPeaks.map((p) => p.time);
  const bpm = estimateBpmFromOnsets(onsetTimes, bpmHint);
  const beatSec = 60 / bpm;

  // Difficulty spacing & density rules
  const minGapSec =
    difficulty === 'santai'
      ? Math.max(0.42, beatSec * 0.85)
      : difficulty === 'normal'
        ? Math.max(0.24, beatSec * 0.46)
        : Math.max(0.15, beatSec * 0.32);

  const allowDouble = difficulty === 'pro' || difficulty === 'normal';
  const startLeadSec = 1.6;
  const endMarginSec = 1.1;

  const filteredNotes: Array<{ time: number; energy: number }> = [];
  let lastTime = -10;

  for (const peak of rawPeaks) {
    if (peak.time < startLeadSec || peak.time > duration - endMarginSec) continue;
    if (peak.time - lastTime >= minGapSec) {
      filteredNotes.push({ time: peak.time, energy: Math.min(1, peak.strength / 4) });
      lastTime = peak.time;
    }
  }

  // If a track is very ambient or quiet and produced too few notes, synthesize steady beat-grid notes
  if (filteredNotes.length < Math.max(8, Math.floor(duration / 2.2))) {
    const step = difficulty === 'santai' ? beatSec * 2 : difficulty === 'normal' ? beatSec : beatSec * 0.5;
    const gridNotes: Array<{ time: number; energy: number }> = [];
    for (let t = startLeadSec; t < duration - endMarginSec; t += step) {
      const frame = Math.min(frameCount - 1, Math.floor(t / hopSec));
      const e = Math.min(1, energies[frame] / Math.max(0.05, maxPeak));
      if (e > 0.08 || gridNotes.length % 2 === 0) {
        gridNotes.push({ time: t, energy: Math.max(0.35, e) });
      }
    }
    if (gridNotes.length > filteredNotes.length) {
      filteredNotes.splice(0, filteredNotes.length, ...gridNotes);
    }
  }

  // Assign 3 ergonomic lanes (Left 0, Center/Down 1, Right 2) with Hold Notes & Double Taps
  const notes: BeatNote[] = [];
  const laneBusyUntil: [number, number, number] = [-1, -1, -1];
  let prevLane: Lane = 1;
  let contourDir = 1;
  let noteId = 1;

  for (let i = 0; i < filteredNotes.length; i++) {
    const item = filteredNotes[i];
    const t = Number(item.time.toFixed(3));
    const roll = (Math.sin(item.time * 7.3 + i * 1.9) + 1) * 0.5;
    let nextLane: Lane;

    if (roll < 0.28) {
      nextLane = ((prevLane + 1) % 3) as Lane;
    } else if (roll < 0.56) {
      nextLane = ((prevLane + 2) % 3) as Lane;
    } else if (roll < 0.84) {
      const candidate = prevLane + contourDir;
      if (candidate < 0 || candidate > 2) {
        contourDir *= -1;
        nextLane = (prevLane + contourDir) as Lane;
      } else {
        nextLane = candidate as Lane;
      }
    } else {
      nextLane = Math.floor(roll * 3) as Lane;
      if (nextLane === prevLane) {
        nextLane = ((prevLane + 1) % 3) as Lane;
      }
    }

    // Ensure target lane isn't occupied by an ongoing Hold Note tail
    if (t < laneBusyUntil[nextLane]) {
      const altLanes: Lane[] = ([0, 1, 2] as Lane[]).filter((l) => t >= laneBusyUntil[l]);
      if (altLanes.length === 0) continue;
      nextLane = altLanes[i % altLanes.length];
    }

    const nextItem = filteredNotes[i + 1];
    const nextGap = nextItem ? nextItem.time - item.time : Math.max(0, duration - item.time - 1.2);

    // Double Tap chords on energetic accents
    const shouldDouble =
      allowDouble &&
      ((difficulty === 'pro' && item.energy > 0.64 && i % 4 === 0) ||
        (difficulty === 'normal' && item.energy > 0.74 && i % 7 === 0 && nextGap >= 0.35));

    let pairLane: Lane | null = null;
    if (shouldDouble) {
      const candidatePair = (nextLane === 1 ? (i % 2 === 0 ? 0 : 2) : nextLane === 0 ? 2 : 0) as Lane;
      if (t >= laneBusyUntil[candidatePair]) {
        pairLane = candidatePair;
      }
    }

    // Hold Notes on musical sustains / longer gaps (never simultaneous with Double Tap)
    let holdDuration: number | undefined;
    if (pairLane === null) {
      const minHoldGap =
        difficulty === 'santai'
          ? Math.max(0.92, beatSec * 1.55)
          : difficulty === 'normal'
            ? Math.max(0.74, beatSec * 1.32)
            : Math.max(0.66, beatSec * 1.18);
      const modulo = difficulty === 'santai' ? 3 : difficulty === 'normal' ? 4 : 5;
      if (nextGap >= minHoldGap && i % modulo === 2 && t + 0.55 < duration - 0.55) {
        const rawDur = Math.min(1.4, Math.max(0.45, nextGap * 0.6));
        if (t + rawDur < duration - 0.5) {
          holdDuration = Number(rawDur.toFixed(3));
        }
      }
    }

    notes.push({
      id: noteId++,
      time: t,
      holdDuration,
      isDouble: pairLane !== null,
      lane: nextLane,
      energy: item.energy,
      hit: false,
      missed: false,
    });
    laneBusyUntil[nextLane] = t + (holdDuration ?? 0) + 0.16;

    if (pairLane !== null) {
      notes.push({
        id: noteId++,
        time: t,
        isDouble: true,
        lane: pairLane,
        energy: item.energy,
        hit: false,
        missed: false,
      });
      laneBusyUntil[pairLane] = t + 0.16;
    }

    prevLane = nextLane;
  }

  return {
    bpm,
    duration,
    chorusStartSec,
    notes,
    waveform,
    audioBuffer,
  };
}
