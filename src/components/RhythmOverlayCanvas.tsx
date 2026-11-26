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
} from '../types/game';

interface RhythmOverlayCanvasProps {
  notes: BeatNote[];
  bpm: number;
  difficulty: Difficulty;
  isPlaying: boolean;
  isPaused: boolean;
  bonusActive: boolean;
  effectStyle?: 'stars' | 'hearts' | 'neon';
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

interface StarBurst {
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

function drawStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  rot: number,
  color: string,
  alpha: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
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
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();
  ctx.restore();
}

export function RhythmOverlayCanvas({
  notes,
  bpm,
  difficulty,
  isPlaying,
  isPaused,
  bonusActive,
  effectStyle = 'stars',
  getAudioTime,
  onJudgement,
}: RhythmOverlayCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pressedRef = useRef<[boolean, boolean, boolean]>([false, false, false]);
  const flashRef = useRef<[number, number, number]>([0, 0, 0]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const starsRef = useRef<StarBurst[]>([]);
  const ringsRef = useRef<HitRing[]>([]);
  const seqRef = useRef(1);

  const propsRef = useRef({
    notes,
    bpm,
    difficulty,
    isPlaying,
    isPaused,
    bonusActive,
    effectStyle,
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
    effectStyle,
    getAudioTime,
    onJudgement,
  };

  const getTrackGeometry = (width: number, height: number) => {
    const isNarrow = width < 640;
    const isShortLandscape = height < 460;
    const railWidth = isNarrow
      ? Math.min(width - 24, 340)
      : isShortLandscape
        ? Math.min(440, width * 0.5)
        : Math.min(540, width * 0.52);
    const railLeft = (width - railWidth) * 0.5;
    const receptorY = isShortLandscape ? height * 0.78 : isNarrow ? height * 0.81 : height * 0.84;
    const radius = isShortLandscape ? 22 : isNarrow ? 25 : 29;
    const laneXs = [
      railLeft + railWidth * 0.18,
      railLeft + railWidth * 0.5,
      railLeft + railWidth * 0.82,
    ];
    return { railWidth, railLeft, receptorY, radius, laneXs };
  };

  const triggerLaneHit = useCallback((lane: Lane) => {
    const {
      notes: curNotes,
      isPlaying: playing,
      isPaused: paused,
      bonusActive: isBonus,
      effectStyle: fxStyle,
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
      if (n.hit || n.missed || n.lane !== lane) continue;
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
      text: type === 'perfect' && isBonus ? 'BONUS!' : cfg.label,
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
      const starCount = type === 'perfect' ? 6 : 3;
      const palette =
        fxStyle === 'hearts'
          ? ['#FF5E7E', '#F472B6', '#FB7185']
          : fxStyle === 'neon'
            ? ['#22D3EE', '#E879F9', '#FBBF24']
            : ['#FBBF24', '#FDE047', '#38BDF8'];
      for (let i = 0; i < starCount; i++) {
        starsRef.current.push({
          x: cx + (Math.random() - 0.5) * 20,
          y: receptorY - 10,
          vx: (Math.random() - 0.5) * 220,
          vy: -140 - Math.random() * 170,
          size: 8 + Math.random() * 7,
          color: palette[i % palette.length],
          rot: Math.random() * Math.PI,
          rotSpeed: (Math.random() - 0.5) * 8,
          age: 0,
          maxAge: 0.65,
        });
      }
    }

    emit({
      id,
      type,
      lane,
      points: cfg.points,
      timestamp: now,
    });
  }, []);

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
      pressedRef.current[lane] = true;
      triggerLaneHit(lane);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const lane = keyMap[e.code];
      if (lane === undefined) return;
      pressedRef.current[lane] = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [triggerLaneHit]);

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
        getAudioTime: getTime,
        onJudgement: emit,
      } = propsRef.current;

      const currentTime = getTime();
      const approachSec = diff === 'santai' ? 1.55 : diff === 'normal' ? 1.25 : 1.02;
      const { railWidth, railLeft, receptorY, radius, laneXs } = getTrackGeometry(width, height);
      const spawnY = -36;

      // Subtle vertical guide rails from top down to the 3 target circles
      for (let l = 0; l < 3; l++) {
        const cx = laneXs[l];
        flashRef.current[l] = Math.max(0, flashRef.current[l] - dt * 6);
        const flash = flashRef.current[l];

        const lineGrad = ctx.createLinearGradient(0, 0, 0, receptorY);
        lineGrad.addColorStop(0, 'rgba(255,255,255,0)');
        lineGrad.addColorStop(0.6, 'rgba(255,255,255,0.22)');
        lineGrad.addColorStop(1, LANE_CONFIG[l].glowColor);

        ctx.beginPath();
        ctx.moveTo(cx, 60);
        ctx.lineTo(cx, receptorY);
        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = pressedRef.current[l] || flash > 0.05 ? 6 : 2.5;
        ctx.stroke();
      }

      // Linear Horizontal Target Bar (matching reference image!)
      const barPad = 14;
      const barH = radius * 2 + barPad;
      const barTop = receptorY - barH * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(railLeft, barTop, railWidth, barH, barH * 0.5);
      ctx.fillStyle = isBonus ? 'rgba(15, 23, 42, 0.84)' : 'rgba(15, 23, 42, 0.72)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = isBonus ? '#FBBF24' : 'rgba(255, 255, 255, 0.65)';
      ctx.stroke();
      ctx.restore();

      // 3 Target Receptors along the horizontal rail
      for (let l = 0; l < 3; l++) {
        const cx = laneXs[l];
        const pressed = pressedRef.current[l];
        const sc = pressed ? 0.9 : 1;

        ctx.save();
        ctx.translate(cx, receptorY);
        ctx.scale(sc, sc);

        // Outer receptor ring
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fillStyle = pressed ? LANE_CONFIG[l].color : 'rgba(30, 41, 59, 0.9)';
        ctx.fill();
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = LANE_CONFIG[l].color;
        ctx.stroke();

        drawArrowGlyph(ctx, 0, 0, radius * 1.15, l as Lane, pressed ? '#1E293B' : '#FFFFFF');
        ctx.restore();

        // Keycap hint cleanly below rail
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
        const label = `${LANE_CONFIG[l].keyLabel} / ${LANE_CONFIG[l].altKeyLabel}`;
        ctx.strokeText(label, cx, barTop + barH + 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(label, cx, barTop + barH + 16);
      }

      // Falling Circular Arrow Tokens + Miss Detection
      if (playing) {
        const missThreshold = JUDGEMENT_CONFIG.good.windowSec + 0.035;
        for (let i = 0; i < curNotes.length; i++) {
          const note = curNotes[i];
          if (note.hit || note.missed) continue;

          const timeUntil = note.time - currentTime;

          if (!paused && timeUntil < -missThreshold) {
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
          if (timeUntil < -0.25) continue;

          const progress = 1 - timeUntil / approachSec;
          const y = spawnY + progress * (receptorY - spawnY);
          const cx = laneXs[note.lane];
          const alpha = Math.min(1, Math.max(0, progress * 4.5));

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(cx, y);

          // Drop shadow
          ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
          ctx.shadowBlur = 10;
          ctx.shadowOffsetY = 4;

          // Circular dark badge with glowing colored ring (like reference!)
          ctx.beginPath();
          ctx.arc(0, 0, radius * 0.94, 0, Math.PI * 2);
          ctx.fillStyle = '#1E293B';
          ctx.fill();

          ctx.shadowColor = 'transparent';
          ctx.lineWidth = 4.5;
          ctx.strokeStyle = LANE_CONFIG[note.lane].color;
          ctx.stroke();

          // Outer dark espresso comic rim
          ctx.beginPath();
          ctx.arc(0, 0, radius * 0.94 + 2.2, 0, Math.PI * 2);
          ctx.lineWidth = 2;
          ctx.strokeStyle = '#FFFFFF';
          ctx.stroke();

          drawArrowGlyph(ctx, 0, 0, radius * 1.12, note.lane, LANE_CONFIG[note.lane].color);
          ctx.restore();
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

      // Star Bursts
      for (let i = starsRef.current.length - 1; i >= 0; i--) {
        const st = starsRef.current[i];
        st.age += dt;
        if (st.age >= st.maxAge) {
          starsRef.current.splice(i, 1);
          continue;
        }
        const t = st.age / st.maxAge;
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.vy += 420 * dt;
        st.rot += st.rotSpeed * dt;
        drawStar(ctx, st.x, st.y, st.size * (1 - t * 0.3), st.rot, st.color, 1 - t);
      }

      // Comic-Pop Judgement Popups (tilted bold outlined typography matching reference!)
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

        ctx.font = 'italic 900 26px "Bricolage Grotesque", sans-serif';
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
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const { laneXs } = getTrackGeometry(rect.width, rect.height);

    // Find nearest of the 3 lanes
    let bestLane: Lane = 0;
    let bestDist = Infinity;
    laneXs.forEach((lx, idx) => {
      const d = Math.abs(x - lx);
      if (d < bestDist) {
        bestDist = d;
        bestLane = idx as Lane;
      }
    });

    pressedRef.current[bestLane] = true;
    triggerLaneHit(bestLane);
  };

  const handlePointerUp = () => {
    pressedRef.current = [false, false, false];
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className="absolute inset-0 w-full h-full touch-none select-none cursor-pointer z-10"
      aria-label="Jalur 3 Panah Rhythm Duta Dance"
    />
  );
}
