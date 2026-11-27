import { useCallback, useEffect, useRef } from 'react';
import { sfxEngine } from '../audio/sfxEngine';
import {
  type BeatNote,
  type Difficulty,
  JUDGEMENT_CONFIG,
  type JudgementEvent,
  type JudgementType,
  LANE_CONFIG,
  type Lane,
  type ParticleStyle,
} from '../types/game';

interface RhythmOverlayCanvasProps {
  notes: BeatNote[];
  bpm: number;
  difficulty: Difficulty;
  isPlaying: boolean;
  isPaused: boolean;
  bonusActive: boolean;
  particleStyle?: ParticleStyle;
  getAudioTime: () => number;
  onJudgement: (event: JudgementEvent) => void;
}

interface FloatingPopup {
  id: number;
  text: string;
  pointsText: string;
  color: string;
  strokeColor: string;
  x: number;
  y: number;
  tilt: number;
  age: number;
  maxAge: number;
}

interface BurstParticle2D {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rot: number;
  rotSpeed: number;
  age: number;
  maxAge: number;
  kind: ParticleStyle;
}

interface HitRing {
  lane: Lane;
  color: string;
  age: number;
  maxAge: number;
}

function drawArrowGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  lane: Lane,
  color: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  const angles: Record<Lane, number> = {
    0: -Math.PI / 2,
    1: Math.PI,
    2: Math.PI / 2,
  };
  ctx.rotate(angles[lane]);

  const s = size * 0.44;
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.lineTo(s * 0.9, -s * 0.05);
  ctx.lineTo(s * 0.38, -s * 0.05);
  ctx.lineTo(s * 0.38, s * 0.85);
  ctx.lineTo(-s * 0.38, s * 0.85);
  ctx.lineTo(-s * 0.38, -s * 0.05);
  ctx.lineTo(-s * 0.9, -s * 0.05);
  ctx.closePath();

  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawBurstParticle(ctx: CanvasRenderingContext2D, p: BurstParticle2D, alpha: number) {
  const t = p.age / p.maxAge;
  const r = p.size * (1 - t * 0.28);

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.globalAlpha = alpha;

  if (p.kind === 'hearts') {
    ctx.beginPath();
    const s = r * 0.85;
    ctx.moveTo(0, s * 0.35);
    ctx.bezierCurveTo(-s, -s * 0.35, -s * 0.55, -s * 1.1, 0, -s * 0.35);
    ctx.bezierCurveTo(s * 0.55, -s * 1.1, s, -s * 0.35, 0, s * 0.35);
    ctx.closePath();
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
  } else if (p.kind === 'lightning') {
    ctx.beginPath();
    ctx.moveTo(r * 0.2, -r * 1.1);
    ctx.lineTo(-r * 0.55, 0);
    ctx.lineTo(0, 0);
    ctx.lineTo(-r * 0.2, r * 1.1);
    ctx.lineTo(r * 0.55, -r * 0.08);
    ctx.lineTo(r * 0.05, -r * 0.08);
    ctx.closePath();
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
  } else {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.44;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
  }

  ctx.restore();
}

export function RhythmOverlayCanvas({
  notes,
  bpm,
  difficulty,
  isPlaying,
  isPaused,
  bonusActive,
  particleStyle = 'default',
  getAudioTime,
  onJudgement,
}: RhythmOverlayCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const heldKeysRef = useRef<[Set<string>, Set<string>, Set<string>]>([
    new Set(),
    new Set(),
    new Set(),
  ]);
  const activePointersRef = useRef<Map<number, Lane>>(new Map());
  const pressedRef = useRef<[boolean, boolean, boolean]>([false, false, false]);
  const flashRef = useRef<[number, number, number]>([0, 0, 0]);
  const activeHoldsRef = useRef<[BeatNote | null, BeatNote | null, BeatNote | null]>([
    null,
    null,
    null,
  ]);

  const popupsRef = useRef<FloatingPopup[]>([]);
  const particlesRef = useRef<BurstParticle2D[]>([]);
  const ringsRef = useRef<HitRing[]>([]);
  const seqRef = useRef(1);

  const propsRef = useRef({
    notes,
    bpm,
    difficulty,
    isPlaying,
    isPaused,
    bonusActive,
    particleStyle,
    getAudioTime,
    onJudgement,
  });
  propsRef.current = {
    notes,
    bpm,
    difficulty,
    isPlaying,
    isPaused,
    bonusActive,
    particleStyle,
    getAudioTime,
    onJudgement,
  };

  const syncPressedState = useCallback(() => {
    const pointerHeld: [boolean, boolean, boolean] = [false, false, false];
    activePointersRef.current.forEach((lane) => {
      pointerHeld[lane] = true;
    });
    for (let l = 0; l < 3; l++) {
      pressedRef.current[l] = heldKeysRef.current[l].size > 0 || pointerHeld[l];
    }
  }, []);

  const getTrackGeometry = (width: number, height: number) => {
    const isNarrow = width < 640;
    const isShortLandscape = height < 460;
    const railWidth = isNarrow
      ? Math.min(width - 24, 340)
      : isShortLandscape
        ? Math.min(440, width * 0.5)
        : Math.min(540, width * 0.52);
    const railLeft = (width - railWidth) * 0.5;
    const receptorY = isShortLandscape ? height * 0.75 : isNarrow ? height * 0.79 : height * 0.82;
    const radius = isShortLandscape ? 22 : isNarrow ? 25 : 29;
    const laneXs = [
      railLeft + railWidth * 0.18,
      railLeft + railWidth * 0.5,
      railLeft + railWidth * 0.82,
    ];
    return { railWidth, railLeft, receptorY, radius, laneXs };
  };

  const spawn2DBurst = useCallback(
    (cx: number, cy: number, count: number, kind: ParticleStyle) => {
      const palette =
        kind === 'hearts'
          ? ['#FF5E7E', '#F472B6', '#FB7185', '#FDA4AF']
          : kind === 'lightning'
            ? ['#22D3EE', '#38BDF8', '#A855F7', '#E0F2FE']
            : kind === 'rainbow'
              ? ['#FF5E7E', '#FBBF24', '#4ADE80', '#22D3EE', '#A855F7', '#F472B6']
              : ['#FBBF24', '#FDE047', '#38BDF8'];

      const finalCount = kind === 'rainbow' ? count + 3 : count;
      for (let i = 0; i < finalCount; i++) {
        particlesRef.current.push({
          x: cx + (Math.random() - 0.5) * 24,
          y: cy - 10,
          vx: (Math.random() - 0.5) * 250,
          vy: -155 - Math.random() * 185,
          size: 8 + Math.random() * 7.5,
          color: palette[i % palette.length],
          rot: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 8,
          age: 0,
          maxAge: 0.68,
          kind,
        });
      }
    },
    [],
  );

  const triggerLaneHit = useCallback(
    (lane: Lane) => {
      const {
        notes: curNotes,
        isPlaying: playing,
        isPaused: paused,
        bonusActive: isBonus,
        particleStyle: fxStyle,
        getAudioTime: getTime,
        onJudgement: emit,
      } = propsRef.current;

      flashRef.current[lane] = 1;
      if (!playing || paused) return;

      const now = getTime();
      let bestNote: BeatNote | null = null;
      let bestAbsDiff = Infinity;

      for (let i = 0; i < curNotes.length; i++) {
        const n = curNotes[i];
        if (n.hit || n.missed || n.holding || n.lane !== lane) continue;
        const diff = Math.abs(n.time - now);
        if (diff <= JUDGEMENT_CONFIG.miss.windowSec && diff < bestAbsDiff) {
          bestAbsDiff = diff;
          bestNote = n;
        }
        if (n.time - now > JUDGEMENT_CONFIG.miss.windowSec) break;
      }

      if (!bestNote) return;

      let type: JudgementType;
      if (bestAbsDiff <= JUDGEMENT_CONFIG.perfect.windowSec) {
        type = 'perfect';
      } else if (bestAbsDiff <= JUDGEMENT_CONFIG.bagus.windowSec) {
        type = 'bagus';
      } else if (bestAbsDiff <= JUDGEMENT_CONFIG.good.windowSec) {
        type = 'good';
      } else {
        type = 'miss';
      }

      if (type === 'miss') {
        bestNote.missed = true;
      } else {
        bestNote.hit = true;
        if ((bestNote.holdDuration ?? 0) > 0) {
          bestNote.holding = true;
          activeHoldsRef.current[lane] = bestNote;
        }
      }

      const cfg = JUDGEMENT_CONFIG[type];
      const id = seqRef.current++;
      sfxEngine.playHit(type);

      const canvas = canvasRef.current;
      const w = canvas ? canvas.clientWidth : 900;
      const h = canvas ? canvas.clientHeight : 600;
      const { laneXs, receptorY } = getTrackGeometry(w, h);
      const cx = laneXs[lane];

      popupsRef.current.push({
        id,
        text: bestNote.holding
          ? 'TAHAN!'
          : type === 'perfect' && isBonus
            ? 'BONUS!'
            : cfg.label,
        pointsText: cfg.points > 0 ? `+${cfg.points}` : `${cfg.points}`,
        color: cfg.color,
        strokeColor: cfg.strokeColor,
        x: cx,
        y: receptorY - 72,
        tilt: lane === 0 ? -0.1 : lane === 2 ? 0.1 : -0.05,
        age: 0,
        maxAge: 0.78,
      });

      ringsRef.current.push({
        lane,
        color: type === 'miss' ? cfg.color : LANE_CONFIG[lane].color,
        age: 0,
        maxAge: 0.36,
      });

      if (type === 'perfect' || type === 'bagus') {
        spawn2DBurst(cx, receptorY, type === 'perfect' ? 7 : 4, fxStyle);
      }

      emit({
        id,
        type,
        lane,
        points: cfg.points,
        timestamp: now,
      });
    },
    [spawn2DBurst],
  );

  // Keyboard listener for 3 lanes: ← / A / J, ↓ / S / Space / K, → / D / L
  useEffect(() => {
    const keyMap: Record<string, Lane> = {
      ArrowLeft: 0,
      KeyA: 0,
      KeyJ: 0,
      ArrowDown: 1,
      KeyS: 1,
      KeyK: 1,
      Space: 1,
      ArrowRight: 2,
      KeyD: 2,
      KeyL: 2,
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const lane = keyMap[e.code];
      if (lane === undefined) return;
      if (propsRef.current.isPlaying) {
        e.preventDefault();
      }
      heldKeysRef.current[lane].add(e.code);
      syncPressedState();
      triggerLaneHit(lane);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const lane = keyMap[e.code];
      if (lane === undefined) return;
      heldKeysRef.current[lane].delete(e.code);
      syncPressedState();
    };

    const onBlur = () => {
      heldKeysRef.current.forEach((s) => s.clear());
      activePointersRef.current.clear();
      syncPressedState();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [syncPressedState, triggerLaneHit]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();

    const render = (nowTs: number) => {
      const dt = Math.min(0.05, (nowTs - lastTs) / 1000);
      lastTs = nowTs;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth || 900;
      const height = canvas.clientHeight || 600;
      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const {
        notes: curNotes,
        difficulty: diff,
        isPlaying: playing,
        isPaused: paused,
        bonusActive: isBonus,
        particleStyle: fxStyle,
        getAudioTime: getTime,
        onJudgement: emit,
      } = propsRef.current;

      const currentTime = getTime();
      const approachSec = diff === 'santai' ? 1.55 : diff === 'normal' ? 1.25 : 1.02;
      const { railWidth, railLeft, receptorY, radius, laneXs } = getTrackGeometry(width, height);
      const spawnY = -36;
      const distToReceptor = receptorY - spawnY;

      // Ergonomic Full-Width Bottom Touch Zones (3 spacious touch panels across the bottom!)
      const touchZoneTop = Math.max(receptorY - radius - 14, height * 0.58);
      const colW = width / 3;
      for (let l = 0; l < 3; l++) {
        const isHeld = pressedRef.current[l];
        const isHoldNoteActive = activeHoldsRef.current[l] !== null;
        if (isHeld || isHoldNoteActive) {
          const zGrad = ctx.createLinearGradient(0, touchZoneTop - 40, 0, height);
          zGrad.addColorStop(0, 'rgba(0,0,0,0)');
          zGrad.addColorStop(1, LANE_CONFIG[l].glowColor);
          ctx.fillStyle = zGrad;
          ctx.fillRect(l * colW, touchZoneTop - 40, colW, height - touchZoneTop + 40);
        }
        if (l > 0) {
          ctx.beginPath();
          ctx.moveTo(l * colW, touchZoneTop + 8);
          ctx.lineTo(l * colW, height - 8);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 6]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Subtle vertical guide rails from top down to the 3 target circles
      for (let l = 0; l < 3; l++) {
        const cx = laneXs[l];
        flashRef.current[l] = Math.max(0, flashRef.current[l] - dt * 6);
        const flash = flashRef.current[l];

        const lineGrad = ctx.createLinearGradient(0, 0, 0, receptorY);
        lineGrad.addColorStop(0, 'rgba(255,255,255,0)');
        lineGrad.addColorStop(0.55, 'rgba(255,255,255,0.22)');
        lineGrad.addColorStop(1, LANE_CONFIG[l].glowColor);

        ctx.beginPath();
        ctx.moveTo(cx, 60);
        ctx.lineTo(cx, receptorY);
        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = pressedRef.current[l] || flash > 0.05 ? 6 : 2.5;
        ctx.stroke();
      }

      // Linear Horizontal Target Bar
      const barPad = 14;
      const barH = radius * 2 + barPad;
      const barTop = receptorY - barH * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(railLeft, barTop, railWidth, barH, barH * 0.5);
      ctx.fillStyle = isBonus ? 'rgba(15, 23, 42, 0.86)' : 'rgba(15, 23, 42, 0.74)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = isBonus ? '#FBBF24' : 'rgba(255, 255, 255, 0.65)';
      ctx.stroke();
      ctx.restore();

      // Update active Hold Notes (completion or early release)
      if (playing && !paused) {
        for (let l = 0; l < 3; l++) {
          const heldNote = activeHoldsRef.current[l];
          if (!heldNote) continue;
          const holdEnd = heldNote.time + (heldNote.holdDuration ?? 0);
          const cx = laneXs[l];

          if (pressedRef.current[l]) {
            if (currentTime >= holdEnd - 0.06) {
              heldNote.holding = false;
              heldNote.holdCompleted = true;
              activeHoldsRef.current[l] = null;

              const id = seqRef.current++;
              sfxEngine.playHit('perfect');
              popupsRef.current.push({
                id,
                text: 'TAHAN SUKSES!',
                pointsText: '+150',
                color: '#FDE047',
                strokeColor: '#92400E',
                x: cx,
                y: receptorY - 76,
                tilt: l === 0 ? -0.08 : l === 2 ? 0.08 : 0,
                age: 0,
                maxAge: 0.82,
              });
              ringsRef.current.push({
                lane: l as Lane,
                color: '#FDE047',
                age: 0,
                maxAge: 0.42,
              });
              spawn2DBurst(cx, receptorY, 6, fxStyle);

              emit({
                id,
                type: 'perfect',
                lane: l as Lane,
                points: 150,
                timestamp: currentTime,
                isHoldBonus: true,
              });
            }
          } else {
            // Released early (with small generous tail grace window)
            if (currentTime >= holdEnd - 0.16) {
              heldNote.holding = false;
              heldNote.holdCompleted = true;
              activeHoldsRef.current[l] = null;

              const id = seqRef.current++;
              sfxEngine.playHit('bagus');
              spawn2DBurst(cx, receptorY, 4, fxStyle);
              emit({
                id,
                type: 'bagus',
                lane: l as Lane,
                points: 100,
                timestamp: currentTime,
                isHoldBonus: true,
              });
            } else {
              heldNote.holding = false;
              activeHoldsRef.current[l] = null;
              popupsRef.current.push({
                id: seqRef.current++,
                text: 'LEPAS!',
                pointsText: '+0',
                color: '#CBD5E1',
                strokeColor: '#334155',
                x: cx,
                y: receptorY - 64,
                tilt: 0,
                age: 0,
                maxAge: 0.55,
              });
            }
          }
        }
      }

      // 3 Target Receptors along the horizontal rail
      for (let l = 0; l < 3; l++) {
        const cx = laneXs[l];
        const pressed = pressedRef.current[l];
        const holdingNow = activeHoldsRef.current[l] !== null;
        const sc = pressed ? 0.91 : 1;

        ctx.save();
        ctx.translate(cx, receptorY);
        ctx.scale(sc, sc);

        if (holdingNow) {
          ctx.beginPath();
          ctx.arc(0, 0, radius * 1.32, 0, Math.PI * 2);
          ctx.fillStyle = LANE_CONFIG[l].glowColor;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fillStyle = pressed ? LANE_CONFIG[l].color : 'rgba(30, 41, 59, 0.9)';
        ctx.fill();
        ctx.lineWidth = holdingNow ? 5 : 3.5;
        ctx.strokeStyle = holdingNow ? '#FFFFFF' : LANE_CONFIG[l].color;
        ctx.stroke();

        drawArrowGlyph(ctx, 0, 0, radius * 1.15, l as Lane, pressed ? '#1E293B' : '#FFFFFF');
        ctx.restore();

        // Keycap + Touch hint cleanly below rail
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
        const label = `${LANE_CONFIG[l].keyLabel} / ${LANE_CONFIG[l].altKeyLabel} · TAP`;
        ctx.strokeText(label, cx, barTop + barH + 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(label, cx, barTop + barH + 16);
      }

      // Falling Notes + Hold Tails + Double Tap Connector Bars + Miss Detection
      if (playing) {
        const missThreshold = JUDGEMENT_CONFIG.good.windowSec + 0.035;
        const visibleDoubles: Array<{ x: number; y: number; time: number; color: string }> = [];

        for (let i = 0; i < curNotes.length; i++) {
          const note = curNotes[i];
          const holdDur = note.holdDuration ?? 0;

          if (note.missed || note.holdCompleted) continue;
          if (note.hit && !note.holding) continue;

          const timeUntil = note.time - currentTime;

          // Head miss check (only if not yet hit)
          if (!note.hit && !paused && timeUntil < -missThreshold) {
            note.missed = true;
            const id = seqRef.current++;
            const cfg = JUDGEMENT_CONFIG.miss;
            sfxEngine.playHit('miss');

            const cx = laneXs[note.lane];
            popupsRef.current.push({
              id,
              text: cfg.label,
              pointsText: `${cfg.points}`,
              color: cfg.color,
              strokeColor: cfg.strokeColor,
              x: cx,
              y: receptorY - 62,
              tilt: (Math.random() - 0.5) * 0.14,
              age: 0,
              maxAge: 0.72,
            });

            emit({
              id,
              type: 'miss',
              lane: note.lane,
              points: cfg.points,
              timestamp: currentTime,
            });
            continue;
          }

          if (timeUntil > approachSec) break;
          const tailEndTime = note.time + holdDur;
          if (tailEndTime - currentTime < -0.25) continue;

          const progress = 1 - timeUntil / approachSec;
          const rawHeadY = spawnY + progress * distToReceptor;
          const headY = note.holding ? receptorY : rawHeadY;
          const cx = laneXs[note.lane];
          const alpha = note.holding ? 1 : Math.min(1, Math.max(0, progress * 4.5));

          // Draw Hold Note Tail behind the note head
          if (holdDur > 0) {
            const tailTimeUntil = tailEndTime - currentTime;
            const tailProgress = 1 - tailTimeUntil / approachSec;
            const tailTopY = Math.min(headY, spawnY + tailProgress * distToReceptor);
            const tailHeight = headY - tailTopY;

            if (tailHeight > 4) {
              const tailW = radius * 0.78;
              ctx.save();
              ctx.globalAlpha = alpha * 0.92;
              ctx.beginPath();
              ctx.roundRect(cx - tailW * 0.5, tailTopY, tailW, tailHeight, tailW * 0.5);
              const tGrad = ctx.createLinearGradient(0, tailTopY, 0, headY);
              tGrad.addColorStop(0, 'rgba(255,255,255,0.85)');
              tGrad.addColorStop(0.35, LANE_CONFIG[note.lane].color);
              tGrad.addColorStop(1, '#1E293B');
              ctx.fillStyle = tGrad;
              ctx.fill();
              ctx.lineWidth = 3;
              ctx.strokeStyle = note.holding ? '#FDE047' : '#FFFFFF';
              ctx.stroke();

              // Inner glowing stripe
              ctx.beginPath();
              ctx.moveTo(cx, tailTopY + 8);
              ctx.lineTo(cx, headY - 8);
              ctx.strokeStyle = note.holding ? '#FDE047' : 'rgba(255,255,255,0.75)';
              ctx.lineWidth = 4;
              ctx.stroke();

              // Tail end cap
              ctx.beginPath();
              ctx.arc(cx, tailTopY + tailW * 0.35, tailW * 0.35, 0, Math.PI * 2);
              ctx.fillStyle = '#FFFFFF';
              ctx.fill();
              ctx.restore();
            }
          }

          if (note.isDouble && !note.hit) {
            visibleDoubles.push({
              x: cx,
              y: headY,
              time: note.time,
              color: LANE_CONFIG[note.lane].color,
            });
          }

          // Note Head
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(cx, headY);

          ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
          ctx.shadowBlur = 10;
          ctx.shadowOffsetY = 4;

          ctx.beginPath();
          ctx.arc(0, 0, radius * 0.94, 0, Math.PI * 2);
          ctx.fillStyle = note.holding ? LANE_CONFIG[note.lane].color : '#1E293B';
          ctx.fill();

          ctx.shadowColor = 'transparent';
          ctx.lineWidth = note.isDouble ? 5.5 : 4.5;
          ctx.strokeStyle = note.holding ? '#FDE047' : LANE_CONFIG[note.lane].color;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(0, 0, radius * 0.94 + 2.2, 0, Math.PI * 2);
          ctx.lineWidth = note.isDouble ? 2.5 : 2;
          ctx.strokeStyle = note.isDouble ? '#FDE047' : '#FFFFFF';
          ctx.stroke();

          drawArrowGlyph(
            ctx,
            0,
            0,
            radius * 1.12,
            note.lane,
            note.holding ? '#0F172A' : LANE_CONFIG[note.lane].color,
          );

          if (holdDur > 0 && !note.holding) {
            ctx.font = '900 9px "JetBrains Mono", monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#FDE047';
            ctx.strokeStyle = '#09090B';
            ctx.lineWidth = 3;
            ctx.strokeText('TAHAN', 0, -radius - 6);
            ctx.fillText('TAHAN', 0, -radius - 6);
          }
          ctx.restore();
        }

        // Draw horizontal glowing connector bars for Double Tap chords
        for (let a = 0; a < visibleDoubles.length; a++) {
          for (let b = a + 1; b < visibleDoubles.length; b++) {
            if (Math.abs(visibleDoubles[a].time - visibleDoubles[b].time) < 0.005) {
              const p1 = visibleDoubles[a];
              const p2 = visibleDoubles[b];
              ctx.save();
              const barGrad = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
              barGrad.addColorStop(0, p1.color);
              barGrad.addColorStop(0.5, '#FDE047');
              barGrad.addColorStop(1, p2.color);
              ctx.beginPath();
              ctx.moveTo(p1.x, p1.y);
              ctx.lineTo(p2.x, p2.y);
              ctx.strokeStyle = '#FFFFFF';
              ctx.lineWidth = 10;
              ctx.stroke();
              ctx.strokeStyle = barGrad;
              ctx.lineWidth = 5;
              ctx.stroke();
              ctx.restore();
            }
          }
        }
      }

      // Hit Rings
      for (let i = ringsRef.current.length - 1; i >= 0; i--) {
        const r = ringsRef.current[i];
        r.age += dt;
        if (r.age >= r.maxAge) {
          ringsRef.current.splice(i, 1);
          continue;
        }
        const t = r.age / r.maxAge;
        const cx = laneXs[r.lane];
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, receptorY, radius * (1 + t * 0.95), 0, Math.PI * 2);
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = 1 - t;
        ctx.lineWidth = 4 * (1 - t);
        ctx.stroke();
        ctx.restore();
      }

      // Custom Particle Bursts (Default Stars / Hearts / Lightning / Rainbow)
      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const st = particlesRef.current[i];
        st.age += dt;
        if (st.age >= st.maxAge) {
          particlesRef.current.splice(i, 1);
          continue;
        }
        const t = st.age / st.maxAge;
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.vy += 420 * dt;
        st.rot += st.rotSpeed * dt;
        drawBurstParticle(ctx, st, 1 - t);
      }

      // Comic-Pop Judgement Popups
      for (let i = popupsRef.current.length - 1; i >= 0; i--) {
        const p = popupsRef.current[i];
        p.age += dt;
        if (p.age >= p.maxAge) {
          popupsRef.current.splice(i, 1);
          continue;
        }
        const t = p.age / p.maxAge;
        const popScale = t < 0.14 ? 0.65 + (t / 0.14) * 0.5 : 1.15 - t * 0.15;
        const y = p.y - t * 44;
        const alpha = t < 0.72 ? 1 : 1 - (t - 0.72) / 0.28;

        ctx.save();
        ctx.translate(p.x, y);
        ctx.rotate(p.tilt);
        ctx.scale(popScale, popScale);
        ctx.globalAlpha = alpha;
        ctx.textAlign = 'center';

        ctx.font = 'italic 900 26px "Rubik", sans-serif';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#FFFFFF';
        ctx.strokeText(p.text, 0, 0);
        ctx.lineWidth = 3;
        ctx.strokeStyle = p.strokeColor;
        ctx.strokeText(p.text, 0, 0);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, 0, 0);

        ctx.font = '800 14px "JetBrains Mono", monospace';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#0F172A';
        ctx.strokeText(p.pointsText, 0, 20);
        ctx.fillStyle = p.pointsText.startsWith('-') ? '#FCA5A5' : '#FFFFFF';
        ctx.fillText(p.pointsText, 0, 20);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [spawn2DBurst]);

  const mapPointerToLane = (x: number, y: number, width: number, height: number): Lane => {
    // Bottom 45% of screen uses full-width 3 equal ergonomic thumb zones!
    if (y >= height * 0.54) {
      return Math.min(2, Math.max(0, Math.floor((x / Math.max(1, width)) * 3))) as Lane;
    }
    const { laneXs } = getTrackGeometry(width, height);
    let bestLane: Lane = 0;
    let bestDist = Infinity;
    laneXs.forEach((lx, idx) => {
      const d = Math.abs(x - lx);
      if (d < bestDist) {
        bestDist = d;
        bestLane = idx as Lane;
      }
    });
    return bestLane;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const lane = mapPointerToLane(x, y, rect.width, rect.height);

    activePointersRef.current.set(e.pointerId, lane);
    syncPressedState();
    triggerLaneHit(lane);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.delete(e.pointerId);
      syncPressedState();
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className="absolute inset-0 w-full h-full touch-none select-none cursor-pointer z-10"
      aria-label="Jalur 3 Panah Rhythm Duta Dance"
    />
  );
}
