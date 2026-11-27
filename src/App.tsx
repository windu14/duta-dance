import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  Coins,
  Crown,
  Edit3,
  FolderOpen,
  Guitar,
  Headphones,
  Home,
  Lock,
  Music2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  ShoppingBag,
  Sliders,
  Sparkles,
  Star,
  Trophy,
  Upload,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { analyzeAudioToChart, decodeMusicTrack } from './audio/audioAnalyzer';
import { sfxEngine } from './audio/sfxEngine';
import { BUILTIN_TRACKS } from './audio/synthTracks';
import { RhythmOverlayCanvas } from './components/RhythmOverlayCanvas';
import { ThreeStage } from './components/ThreeStage';
import type { CharacterLoadoutProps } from './three/duduBubuModels';
import {
  type AnalyzedChart,
  type BeatNote,
  type CharacterId,
  type CharacterLoadout,
  type Difficulty,
  type GameScreen,
  type GameStats,
  JUDGEMENT_CONFIG,
  type JudgementEvent,
  type MusicTrack,
  type ParticleStyle,
  type PlayerProfile,
  SHOP_ITEMS,
  type SingleCharacterId,
  type StageThemeId,
} from './types/game';

interface FolderApiTrack {
  id: string;
  filename: string;
  title: string;
  url: string;
  ext: string;
  sizeBytes: number;
}

type MusicFilterTab = 'all' | 'folder' | 'builtin' | 'upload';
type ShopFilterTab = 'all' | 'char' | 'fx' | 'theme';

const PROFILE_STORAGE_KEY = 'duta_dance_profile_v3';

const EMPTY_CHAR_LOADOUT: CharacterLoadout = {
  guitarId: null,
  headphoneId: null,
  patternId: null,
};

const DEFAULT_PROFILE: PlayerProfile = {
  name: 'Dancer Duta',
  totalScore: 0,
  bestScore: 0,
  bestCombo: 0,
  songsPlayed: 0,
  coins: 200,
  ownedItems: [],
  equippedByChar: {
    dudu: { ...EMPTY_CHAR_LOADOUT },
    bubu: { ...EMPTY_CHAR_LOADOUT },
    riko: { ...EMPTY_CHAR_LOADOUT },
  },
  equippedStageLightId: null,
  equippedParticleId: null,
  equippedStageThemeId: null,
  records: {},
};

const SINGLE_CHAR_TABS: Array<{ id: SingleCharacterId; label: string; accent: string }> = [
  { id: 'dudu', label: 'Dudu', accent: '#C59373' },
  { id: 'bubu', label: 'Bubu', accent: '#FF5E7E' },
  { id: 'riko', label: 'Riko', accent: '#22D3EE' },
];

const CHARACTER_OPTIONS: Array<{
  id: CharacterId;
  name: string;
  tag: string;
  role: string;
  accent: string;
  bgTint: string;
  hasGuitar?: boolean;
}> = [
  {
    id: 'dudu',
    name: 'Dudu',
    tag: 'LEAD DANCER',
    role: 'Beruang Karamel · Joget Energik',
    accent: '#C59373',
    bgTint: 'from-[#C59373] to-[#784930]',
  },
  {
    id: 'bubu',
    name: 'Bubu',
    tag: 'POP STAR',
    role: 'Panda Dasi Kupu · Pop Idol',
    accent: '#FF5E7E',
    bgTint: 'from-[#FF5E7E] to-[#9F1239]',
  },
  {
    id: 'riko',
    name: 'Riko',
    tag: 'GUITARIST',
    role: 'Gitaris Bintang · Gitar Listrik 3D',
    accent: '#22D3EE',
    bgTint: 'from-[#22D3EE] to-[#0E7490]',
    hasGuitar: true,
  },
  {
    id: 'trio',
    name: 'Trio Band',
    tag: 'FULL CREW',
    role: 'Dudu, Bubu & Riko Konser Bareng',
    accent: '#FBBF24',
    bgTint: 'from-[#FBBF24] to-[#B45309]',
    hasGuitar: true,
  },
];

const DIFFICULTY_OPTIONS: Array<{
  id: Difficulty;
  label: string;
  hint: string;
}> = [
  { id: 'santai', label: 'Santai', hint: 'Tempo nyaman' },
  { id: 'normal', label: 'Normal', hint: 'Seimbang' },
  { id: 'pro', label: 'Pro', hint: 'Cepat & padat' },
];

function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      ownedItems: Array.isArray(parsed.ownedItems) ? parsed.ownedItems : [],
      equippedByChar: {
        dudu: { ...EMPTY_CHAR_LOADOUT, ...(parsed.equippedByChar?.dudu || {}) },
        bubu: { ...EMPTY_CHAR_LOADOUT, ...(parsed.equippedByChar?.bubu || {}) },
        riko: { ...EMPTY_CHAR_LOADOUT, ...(parsed.equippedByChar?.riko || {}) },
      },
      equippedStageLightId: parsed.equippedStageLightId ?? null,
      equippedParticleId: parsed.equippedParticleId ?? null,
      equippedStageThemeId: parsed.equippedStageThemeId ?? null,
      records: parsed.records || {},
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

function resolveStageLoadout(loadout: CharacterLoadout): CharacterLoadoutProps {
  const guitarItem = SHOP_ITEMS.find((i) => i.id === loadout.guitarId);
  const hpItem = SHOP_ITEMS.find((i) => i.id === loadout.headphoneId);
  const patternItem = SHOP_ITEMS.find((i) => i.id === loadout.patternId);
  return {
    guitarHex: guitarItem?.guitarHex ?? null,
    headphoneHex: hpItem?.headphoneHex ?? null,
    patternStyle: patternItem?.patternStyle ?? null,
  };
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatFileSize(bytes?: number): string {
  if (bytes === undefined) return '';
  if (bytes === 0) return '0 KB (Kosong)';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function createInitialStats(): GameStats {
  return {
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfect: 0,
    bagus: 0,
    good: 0,
    miss: 0,
    health: 75,
    bonusCharge: 0,
    bonusStars: 0,
    bonusRemainingSec: 0,
    lastJudgement: null,
    danceTimeActive: false,
  };
}

export default function App() {
  const [screen, setScreen] = useState<GameScreen>('menu');
  const [character, setCharacter] = useState<CharacterId>('trio');
  const [shopTargetChar, setShopTargetChar] = useState<SingleCharacterId>('dudu');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [musicTab, setMusicTab] = useState<MusicFilterTab>('all');

  const [profile, setProfile] = useState<PlayerProfile>(loadProfile);
  const [nameDraft, setNameDraft] = useState(profile.name);
  const [nameSavedBanner, setNameSavedBanner] = useState(false);

  const [showShopModal, setShowShopModal] = useState(false);
  const [shopCategory, setShopCategory] = useState<ShopFilterTab>('all');

  const [folderTracks, setFolderTracks] = useState<MusicTrack[]>([]);
  const [uploadedTracks, setUploadedTracks] = useState<MusicTrack[]>([]);
  const [folderScanning, setFolderScanning] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const allTracks = useMemo(
    () => [...folderTracks, ...uploadedTracks, ...BUILTIN_TRACKS],
    [folderTracks, uploadedTracks],
  );

  const filteredTracks = useMemo(() => {
    if (musicTab === 'all') return allTracks;
    return allTracks.filter((t) => t.source === musicTab);
  }, [allTracks, musicTab]);

  const [selectedTrackId, setSelectedTrackId] = useState<string>(BUILTIN_TRACKS[0].id);
  const selectedTrack = useMemo(
    () => allTracks.find((t) => t.id === selectedTrackId) || BUILTIN_TRACKS[0],
    [allTracks, selectedTrackId],
  );

  const [chart, setChart] = useState<AnalyzedChart | null>(null);
  const [activeNotes, setActiveNotes] = useState<BeatNote[]>([]);
  const [loadingTrack, setLoadingTrack] = useState(false);
  const [startingQuickPlay, setStartingQuickPlay] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);

  const [autoPreviewEnabled, setAutoPreviewEnabled] = useState(true);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewTrackId, setPreviewTrackId] = useState<string | null>(null);
  const [previewSecondsLeft, setPreviewSecondsLeft] = useState(0);
  const [previewMoveSeq, setPreviewMoveSeq] = useState(0);

  const [countdown, setCountdown] = useState<number | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [musicVolume, setMusicVolume] = useState(0.8);
  const [sfxVolume, setSfxVolume] = useState(0.75);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [stats, setStats] = useState<GameStats>(createInitialStats);
  const [lastRunReward, setLastRunReward] = useState<{ coinsEarned: number; isNewBest: boolean }>({
    coinsEarned: 0,
    isNewBest: false,
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const audioStartTimeRef = useRef<number>(0);
  const pausedOffsetRef = useRef<number>(0);
  const decodedCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
  const chorusCacheRef = useRef<Map<string, number>>(new Map());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const previewTickTimerRef = useRef<number | null>(null);
  const hoverPreviewTimerRef = useRef<number | null>(null);
  const previewRequestSeqRef = useRef<number>(0);
  const prevBonusActiveRef = useRef(false);
  const resultRecordedRef = useRef(false);

  const playerLevel = useMemo(
    () => Math.max(1, 1 + Math.floor(profile.totalScore / 5000)),
    [profile.totalScore],
  );

  const activeCharOption = useMemo(
    () => CHARACTER_OPTIONS.find((c) => c.id === character) || CHARACTER_OPTIONS[3],
    [character],
  );

  const duduLoadout = useMemo(
    () => resolveStageLoadout(profile.equippedByChar.dudu),
    [profile.equippedByChar.dudu],
  );
  const bubuLoadout = useMemo(
    () => resolveStageLoadout(profile.equippedByChar.bubu),
    [profile.equippedByChar.bubu],
  );
  const rikoLoadout = useMemo(
    () => resolveStageLoadout(profile.equippedByChar.riko),
    [profile.equippedByChar.riko],
  );

  const activeParticleStyle: ParticleStyle = useMemo(() => {
    const found = SHOP_ITEMS.find((i) => i.id === profile.equippedParticleId);
    return found?.particleStyle ?? 'default';
  }, [profile.equippedParticleId]);

  const activeStageTheme: StageThemeId = useMemo(() => {
    const found = SHOP_ITEMS.find((i) => i.id === profile.equippedStageThemeId);
    return found?.stageTheme ?? 'default';
  }, [profile.equippedStageThemeId]);

  // Sync shop target character when selecting a single character
  useEffect(() => {
    if (character !== 'trio') {
      setShopTargetChar(character);
    }
  }, [character]);

  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore storage quota errors
    }
  }, [profile]);

  const openShopModal = useCallback(() => {
    sfxEngine.playUiClick();
    if (character !== 'trio') {
      setShopTargetChar(character);
    }
    setShowShopModal(true);
  }, [character]);

  const commitPlayerName = () => {
    const trimmed = nameDraft.trim();
    if (trimmed) {
      setProfile((prev) => ({ ...prev, name: trimmed.slice(0, 18) }));
      setNameSavedBanner(true);
      window.setTimeout(() => setNameSavedBanner(false), 1800);
    } else {
      setNameDraft(profile.name);
    }
  };

  // Strictly equip item to ONLY the targeted single character (or global stage/FX)
  const handleShopBuyOrToggle = (itemId: string) => {
    const item = SHOP_ITEMS.find((x) => x.id === itemId);
    if (!item || !item.available) return;
    sfxEngine.playUiClick();

    setProfile((prev) => {
      const alreadyOwned = prev.ownedItems.includes(item.id);
      if (!alreadyOwned && prev.coins < item.price) {
        return prev;
      }

      const nextCoins = alreadyOwned ? prev.coins : prev.coins - item.price;
      const nextOwned = alreadyOwned ? prev.ownedItems : [...prev.ownedItems, item.id];

      if (item.slot === 'stage') {
        const isStageActive = prev.equippedStageLightId === item.id;
        return {
          ...prev,
          coins: nextCoins,
          ownedItems: nextOwned,
          equippedStageLightId: isStageActive ? null : item.id,
        };
      }

      if (item.slot === 'particle') {
        const isFxActive = prev.equippedParticleId === item.id;
        return {
          ...prev,
          coins: nextCoins,
          ownedItems: nextOwned,
          equippedParticleId: isFxActive ? null : item.id,
        };
      }

      if (item.slot === 'stageTheme') {
        const isThemeActive = prev.equippedStageThemeId === item.id;
        return {
          ...prev,
          coins: nextCoins,
          ownedItems: nextOwned,
          equippedStageThemeId: isThemeActive ? null : item.id,
        };
      }

      const targetLoadout = { ...prev.equippedByChar[shopTargetChar] };
      if (item.slot === 'guitar') {
        targetLoadout.guitarId = targetLoadout.guitarId === item.id ? null : item.id;
      } else if (item.slot === 'headphone') {
        targetLoadout.headphoneId = targetLoadout.headphoneId === item.id ? null : item.id;
      } else if (item.slot === 'pattern') {
        targetLoadout.patternId = targetLoadout.patternId === item.id ? null : item.id;
      }

      return {
        ...prev,
        coins: nextCoins,
        ownedItems: nextOwned,
        equippedByChar: {
          ...prev.equippedByChar,
          [shopTargetChar]: targetLoadout,
        },
      };
    });
    setPreviewMoveSeq((n) => n + 1);
  };

  const getOrCreateAudioCtx = useCallback(() => {
    if (!audioCtxRef.current) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;

      const gain = ctx.createGain();
      gain.gain.value = isMuted ? 0 : musicVolume;

      analyser.connect(gain);
      gain.connect(ctx.destination);

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      gainNodeRef.current = gain;
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, [isMuted, musicVolume]);

  useEffect(() => {
    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setTargetAtTime(
        isMuted ? 0 : musicVolume,
        audioCtxRef.current.currentTime,
        0.02,
      );
    }
  }, [isMuted, musicVolume]);

  useEffect(() => {
    sfxEngine.setVolume(sfxVolume);
    sfxEngine.setMuted(isMuted);
  }, [sfxVolume, isMuted]);

  const stopAudioPlayback = useCallback(() => {
    previewRequestSeqRef.current += 1;
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (previewTickTimerRef.current !== null) {
      window.clearInterval(previewTickTimerRef.current);
      previewTickTimerRef.current = null;
    }
    if (hoverPreviewTimerRef.current !== null) {
      window.clearTimeout(hoverPreviewTimerRef.current);
      hoverPreviewTimerRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.onended = null;
        sourceNodeRef.current.stop();
        sourceNodeRef.current.disconnect();
      } catch {
        // Already stopped
      }
      sourceNodeRef.current = null;
    }
    setPreviewPlaying(false);
    setPreviewTrackId(null);
    setPreviewSecondsLeft(0);
  }, []);

  const startBufferAtOffset = useCallback(
    (buffer: AudioBuffer, offsetSec: number, loop = false, durationSec?: number) => {
      stopAudioPlayback();
      const ctx = getOrCreateAudioCtx();
      const analyser = analyserRef.current;
      if (!analyser) return;

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = loop;
      source.connect(analyser);

      const startAt = ctx.currentTime + 0.04;
      audioStartTimeRef.current = startAt - offsetSec;
      if (durationSec !== undefined) {
        source.start(startAt, offsetSec, durationSec);
      } else {
        source.start(startAt, offsetSec);
      }
      sourceNodeRef.current = source;
    },
    [getOrCreateAudioCtx, stopAudioPlayback],
  );

  const scanMusicFolder = useCallback(async (autoSelectValid = false) => {
    setFolderScanning(true);
    try {
      let data: { files?: FolderApiTrack[] } | null = null;
      const res = await fetch('/api/music');
      if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
        data = (await res.json()) as { files?: FolderApiTrack[] };
      } else {
        const fallbackRes = await fetch('/music-manifest.json');
        if (fallbackRes.ok) {
          data = (await fallbackRes.json()) as { files?: FolderApiTrack[] };
        }
      }

      if (data) {
        const mapped: MusicTrack[] = (data.files || []).map((f) => ({
          id: f.id,
          title: f.title,
          subtitle: `public/music · ${formatFileSize(f.sizeBytes)}`,
          source: 'folder',
          url: f.url,
          ext: f.ext,
          sizeBytes: f.sizeBytes,
        }));
        setFolderTracks(mapped);
        if (autoSelectValid) {
          const firstValid = mapped.find((t) => (t.sizeBytes ?? 1) > 0);
          if (firstValid) {
            setSelectedTrackId(firstValid.id);
          }
        }
      }
    } catch {
      // Fallback gracefully
    } finally {
      setFolderScanning(false);
    }
  }, []);

  useEffect(() => {
    scanMusicFolder(true);
  }, [scanMusicFolder]);

  const playChorusPreviewForTrack = useCallback(
    async (track: MusicTrack) => {
      if (track.sizeBytes === 0) return;
      const reqId = ++previewRequestSeqRef.current;

      try {
        const ctx = getOrCreateAudioCtx();
        let buffer = decodedCacheRef.current.get(track.id);
        if (!buffer) {
          buffer = await decodeMusicTrack(track, ctx);
          decodedCacheRef.current.set(track.id, buffer);
        }
        if (reqId !== previewRequestSeqRef.current) return;

        let chorusStart = chorusCacheRef.current.get(track.id);
        if (chorusStart === undefined) {
          const quickChart = analyzeAudioToChart(buffer, difficulty, track.bpmHint);
          chorusStart = quickChart.chorusStartSec;
          chorusCacheRef.current.set(track.id, chorusStart);
        }

        const clipLen = Math.min(10, Math.max(2, buffer.duration - chorusStart));
        startBufferAtOffset(buffer, chorusStart, false, clipLen);
        setPreviewPlaying(true);
        setPreviewTrackId(track.id);

        const startedAt = performance.now();
        setPreviewSecondsLeft(Math.ceil(clipLen));
        previewTickTimerRef.current = window.setInterval(() => {
          const elapsedPreview = (performance.now() - startedAt) / 1000;
          const rem = Math.max(0, Math.ceil(clipLen - elapsedPreview));
          setPreviewSecondsLeft(rem);
          if (elapsedPreview >= clipLen) {
            stopAudioPlayback();
          }
        }, 200);
      } catch {
        // Ignore preview decode errors silently on hover
      }
    },
    [difficulty, getOrCreateAudioCtx, startBufferAtOffset, stopAudioPlayback],
  );

  useEffect(() => {
    if (screen !== 'songs') return;
    let cancelled = false;

    async function prepareTrack() {
      if (selectedTrack.sizeBytes === 0) {
        setChart(null);
        setLoadingTrack(false);
        setTrackError(
          `File "${selectedTrack.title}" di folder public/music/ masih kosong (0 KB). Silakan isi dengan file MP3/OGG/WAV yang valid.`,
        );
        return;
      }

      setLoadingTrack(true);
      setTrackError(null);
      try {
        const ctx = getOrCreateAudioCtx();
        let buffer = decodedCacheRef.current.get(selectedTrack.id);
        if (!buffer) {
          buffer = await decodeMusicTrack(selectedTrack, ctx);
          decodedCacheRef.current.set(selectedTrack.id, buffer);
        }
        if (cancelled) return;
        const analyzed = analyzeAudioToChart(buffer, difficulty, selectedTrack.bpmHint);
        chorusCacheRef.current.set(selectedTrack.id, analyzed.chorusStartSec);
        setChart(analyzed);
      } catch (err) {
        if (!cancelled) {
          setTrackError(
            err instanceof Error ? err.message : 'Format audio tidak dapat dibaca browser.',
          );
          setChart(null);
        }
      } finally {
        if (!cancelled) {
          setLoadingTrack(false);
        }
      }
    }

    prepareTrack();
    return () => {
      cancelled = true;
    };
  }, [selectedTrack, difficulty, screen, getOrCreateAudioCtx]);

  const toggleSongPreview = useCallback(() => {
    if (!chart) return;
    sfxEngine.playUiClick();
    if (previewPlaying && previewTrackId === selectedTrack.id) {
      stopAudioPlayback();
    } else {
      playChorusPreviewForTrack(selectedTrack);
    }
  }, [
    chart,
    playChorusPreviewForTrack,
    previewPlaying,
    previewTrackId,
    selectedTrack,
    stopAudioPlayback,
  ]);

  const getAudioTime = useCallback(() => {
    if (countdown !== null) return -1;
    if (isPaused) return pausedOffsetRef.current;
    const ctx = audioCtxRef.current;
    if (!ctx) return 0;
    return Math.max(0, ctx.currentTime - audioStartTimeRef.current);
  }, [countdown, isPaused]);

  const launchChartPlayback = useCallback(
    (targetChart: AnalyzedChart) => {
      stopAudioPlayback();
      sfxEngine.playCountdownTick(false);

      const freshNotes: BeatNote[] = targetChart.notes.map((n) => ({
        ...n,
        hit: false,
        missed: false,
        holding: false,
        holdCompleted: false,
      }));
      setChart(targetChart);
      setActiveNotes(freshNotes);
      setStats(createInitialStats());
      prevBonusActiveRef.current = false;
      resultRecordedRef.current = false;
      setElapsedTime(0);
      setIsPaused(false);
      pausedOffsetRef.current = 0;

      getOrCreateAudioCtx();

      setScreen('playing');
      setCountdown(3);

      let step = 3;
      countdownTimerRef.current = window.setInterval(() => {
        step -= 1;
        if (step > 0) {
          sfxEngine.playCountdownTick(false);
          setCountdown(step);
        } else {
          if (countdownTimerRef.current !== null) {
            window.clearInterval(countdownTimerRef.current);
            countdownTimerRef.current = null;
          }
          sfxEngine.playCountdownTick(true);
          setCountdown(null);
          startBufferAtOffset(targetChart.audioBuffer, 0, false);
        }
      }, 650);
    },
    [getOrCreateAudioCtx, startBufferAtOffset, stopAudioPlayback],
  );

  const startGame = useCallback(() => {
    if (!chart) return;
    launchChartPlayback(chart);
  }, [chart, launchChartPlayback]);

  const handleQuickStart = useCallback(async () => {
    sfxEngine.playUiClick();
    if (chart) {
      launchChartPlayback(chart);
      return;
    }
    if (selectedTrack.sizeBytes === 0) {
      setScreen('songs');
      return;
    }
    setStartingQuickPlay(true);
    try {
      const ctx = getOrCreateAudioCtx();
      let buffer = decodedCacheRef.current.get(selectedTrack.id);
      if (!buffer) {
        buffer = await decodeMusicTrack(selectedTrack, ctx);
        decodedCacheRef.current.set(selectedTrack.id, buffer);
      }
      const analyzed = analyzeAudioToChart(buffer, difficulty, selectedTrack.bpmHint);
      launchChartPlayback(analyzed);
    } catch {
      setScreen('songs');
    } finally {
      setStartingQuickPlay(false);
    }
  }, [chart, difficulty, getOrCreateAudioCtx, launchChartPlayback, selectedTrack]);

  const togglePause = useCallback(() => {
    if (!chart || countdown !== null) return;
    sfxEngine.playUiClick();
    if (!isPaused) {
      const current = getAudioTime();
      pausedOffsetRef.current = current;
      stopAudioPlayback();
      setIsPaused(true);
    } else {
      setIsPaused(false);
      startBufferAtOffset(chart.audioBuffer, pausedOffsetRef.current, false);
    }
  }, [chart, countdown, getAudioTime, isPaused, startBufferAtOffset, stopAudioPlayback]);

  const goToScreen = useCallback(
    (target: GameScreen) => {
      sfxEngine.playUiClick();
      stopAudioPlayback();
      setCountdown(null);
      setIsPaused(false);
      if (target === 'profile') {
        setNameDraft(profile.name);
      }
      setScreen(target);
    },
    [profile.name, stopAudioPlayback],
  );

  const totalJudged = stats.perfect + stats.bagus + stats.good + stats.miss;
  const accuracyPct = useMemo(() => {
    if (totalJudged === 0) return 100;
    const weighted = stats.perfect * 1 + stats.bagus * 0.75 + stats.good * 0.5;
    return Math.round((weighted / totalJudged) * 100);
  }, [stats.perfect, stats.bagus, stats.good, totalJudged]);

  const grade = useMemo(() => {
    if (accuracyPct >= 93 && stats.miss <= 2) return 'S';
    if (accuracyPct >= 82) return 'A';
    if (accuracyPct >= 68) return 'B';
    return 'C';
  }, [accuracyPct, stats.miss]);

  useEffect(() => {
    if (screen !== 'playing' || !chart || countdown !== null || isPaused) return;

    const timer = window.setInterval(() => {
      const now = getAudioTime();
      setElapsedTime(Math.min(chart.duration, now));
      setStats((prev) => {
        if (!prev.danceTimeActive || prev.bonusRemainingSec <= 0) return prev;
        const nextRem = Math.max(0, prev.bonusRemainingSec - 0.08);
        if (nextRem <= 0) {
          prevBonusActiveRef.current = false;
          return { ...prev, bonusRemainingSec: 0, danceTimeActive: false };
        }
        return { ...prev, bonusRemainingSec: nextRem };
      });
      if (now >= chart.duration + 0.35) {
        stopAudioPlayback();
        sfxEngine.playResultFanfare();
        setScreen('results');
      }
    }, 80);

    return () => window.clearInterval(timer);
  }, [screen, chart, countdown, isPaused, getAudioTime, stopAudioPlayback]);

  useEffect(() => {
    if (screen !== 'results' || resultRecordedRef.current) return;
    resultRecordedRef.current = true;

    const finalScore = Math.max(0, stats.score);
    const coinsEarned = Math.max(
      15,
      Math.round(finalScore / 180) + (grade === 'S' ? 40 : grade === 'A' ? 25 : 10),
    );
    let isNewBest = false;

    setProfile((prev) => {
      const prevRec = prev.records[selectedTrack.id];
      const nextBestSong = prevRec ? Math.max(prevRec.bestScore, finalScore) : finalScore;
      isNewBest = !prevRec || finalScore > prevRec.bestScore;

      const gradeRank = (g: string) => (g === 'S' ? 4 : g === 'A' ? 3 : g === 'B' ? 2 : 1);
      const nextGrade =
        prevRec && gradeRank(prevRec.bestGrade) > gradeRank(grade) ? prevRec.bestGrade : grade;

      return {
        ...prev,
        totalScore: prev.totalScore + finalScore,
        bestScore: Math.max(prev.bestScore, finalScore),
        bestCombo: Math.max(prev.bestCombo, stats.maxCombo),
        songsPlayed: prev.songsPlayed + 1,
        coins: prev.coins + coinsEarned,
        records: {
          ...prev.records,
          [selectedTrack.id]: {
            bestScore: nextBestSong,
            bestAccuracy: prevRec ? Math.max(prevRec.bestAccuracy, accuracyPct) : accuracyPct,
            bestGrade: nextGrade,
          },
        },
      };
    });

    setLastRunReward({ coinsEarned, isNewBest });
  }, [screen, stats.score, stats.maxCombo, grade, accuracyPct, selectedTrack.id]);

  useEffect(() => {
    return () => stopAudioPlayback();
  }, [stopAudioPlayback]);

  const handleJudgement = useCallback((event: JudgementEvent) => {
    setStats((prev) => {
      const isHit = event.type !== 'miss';
      // Grace shield: if in Bonus Fever with >= 35% charge, 1 miss drains shield instead of resetting combo!
      const shieldSavesCombo =
        !isHit && prev.danceTimeActive && prev.bonusCharge >= 35 && prev.bonusRemainingSec > 1.5;

      const nextCombo = isHit ? prev.combo + 1 : shieldSavesCombo ? prev.combo : 0;

      const chargeGain =
        event.type === 'perfect'
          ? 14
          : event.type === 'bagus'
            ? 9
            : event.type === 'good'
              ? 5
              : shieldSavesCombo
                ? -28
                : -12;
      const nextCharge = Math.max(0, Math.min(100, prev.bonusCharge + chargeGain));
      let nextStars = prev.bonusStars;
      if (nextCharge >= 100 && prev.bonusCharge < 100) {
        nextStars += 1;
      }

      let nextRemaining = prev.bonusRemainingSec;
      const shouldActivate = nextCombo >= 8 || nextCharge >= 100;
      if (shouldActivate && !prev.danceTimeActive) {
        nextRemaining = 11;
      } else if (prev.danceTimeActive && isHit) {
        nextRemaining = Math.min(12, Math.max(nextRemaining, 5) + 0.55);
      } else if (!isHit && !shieldSavesCombo) {
        nextRemaining = Math.max(0, nextRemaining - 4);
      } else if (shieldSavesCombo) {
        nextRemaining = Math.max(0, nextRemaining - 2.2);
      }

      const danceTimeActive = nextRemaining > 0 && (prev.danceTimeActive || shouldActivate);
      if (danceTimeActive && !prevBonusActiveRef.current) {
        prevBonusActiveRef.current = true;
        sfxEngine.playBonusActivate();
      } else if (!danceTimeActive) {
        prevBonusActiveRef.current = false;
        nextRemaining = 0;
      }

      const healthGain =
        event.type === 'perfect' ? 5 : event.type === 'bagus' ? 3 : event.type === 'good' ? 1 : -7;
      const nextHealth = Math.max(8, Math.min(100, prev.health + healthGain));

      const comboMultiplier = danceTimeActive && isHit ? 1.5 : 1;
      const deltaPoints =
        event.points > 0 ? Math.round(event.points * comboMultiplier) : event.points;

      return {
        score: prev.score + deltaPoints,
        combo: nextCombo,
        maxCombo: Math.max(prev.maxCombo, nextCombo),
        perfect: prev.perfect + (event.type === 'perfect' && !event.isHoldBonus ? 1 : 0),
        bagus: prev.bagus + (event.type === 'bagus' && !event.isHoldBonus ? 1 : 0),
        good: prev.good + (event.type === 'good' ? 1 : 0),
        miss: prev.miss + (event.type === 'miss' ? 1 : 0),
        health: nextHealth,
        bonusCharge: nextCharge,
        bonusStars: nextStars,
        bonusRemainingSec: nextRemaining,
        lastJudgement: {
          ...event,
          points: deltaPoints,
        },
        danceTimeActive,
      };
    });
  }, []);

  const ingestUploadedFile = useCallback((file: File) => {
    const ext = (file.name.split('.').pop() || 'AUDIO').toUpperCase();
    const cleanTitle = file.name
      .replace(/\.[^/.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    const newTrack: MusicTrack = {
      id: `upload:${file.name}:${file.size}:${Date.now()}`,
      title: cleanTitle || file.name,
      subtitle: `Unggahan Lokal · ${formatFileSize(file.size)}`,
      source: 'upload',
      file,
      ext,
      sizeBytes: file.size,
    };
    setUploadedTracks((prev) => [newTrack, ...prev]);
    setSelectedTrackId(newTrack.id);
    setMusicTab('all');
  }, []);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) ingestUploadedFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) ingestUploadedFile(file);
  };

  const remainingTime = chart ? Math.max(0, chart.duration - elapsedTime) : 0;
  const stageCharacter: CharacterId = screen === 'menu' ? 'trio' : character;

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#1F1438] text-white select-none">
      {/* Persistent Full-Viewport 3D Stage */}
      <div className="absolute inset-0 z-0">
        <ThreeStage
          character={stageCharacter}
          sceneMode={screen}
          bpm={chart?.bpm || selectedTrack.bpmHint || 120}
          danceTime={screen === 'playing' && stats.danceTimeActive}
          combo={screen === 'playing' ? stats.combo : 0}
          isPlaying={
            screen === 'menu' ||
            screen === 'characters' ||
            screen === 'profile' ||
            (screen === 'playing' && countdown === null && !isPaused) ||
            (screen === 'songs' && previewPlaying)
          }
          lastJudgement={stats.lastJudgement}
          analyserNode={analyserRef.current}
          previewMoveSeq={previewMoveSeq}
          duduLoadout={duduLoadout}
          bubuLoadout={bubuLoadout}
          rikoLoadout={rikoLoadout}
          stageConcertLight={Boolean(profile.equippedStageLightId)}
          particleStyle={activeParticleStyle}
          stageTheme={activeStageTheme}
        />
      </div>

      {/* Golden Screen Edge Glow DURING BONUS */}
      {screen === 'playing' && stats.danceTimeActive && (
        <div
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-300"
          style={{
            boxShadow:
              'inset 0 0 90px rgba(251, 191, 36, 0.75), inset 0 0 28px rgba(251, 191, 36, 0.9)',
          }}
        />
      )}

      {/* Animated Screen Transitions Wrapper */}
      <AnimatePresence mode="wait">
        {/* ================================================================= */}
        {/* SCREEN 1: MAIN MENU (4 CLEAN BUTTONS + PROFILE ENTRY TOP-LEFT)    */}
        {/* ================================================================= */}
        {screen === 'menu' && (
          <motion.div
            key="screen-menu"
            initial={{ opacity: 0, scale: 0.985, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 1.015, y: -10 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-20 w-full h-full flex flex-col justify-between p-3 sm:p-6 lg:p-9 [@media(max-height:500px)]:p-2.5 pointer-events-none"
          >
            {/* Subtle Comic Halftone Corner Framing */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden opacity-25"
            >
              <div className="absolute -left-24 -top-24 w-72 h-72 rotate-12 bg-[#EC4899] halftone-dots-light" />
              <div className="absolute -right-24 -bottom-24 w-80 h-80 -rotate-12 bg-[#22D3EE] halftone-dots-light" />
            </div>

            {/* TOP BAR: Profile & Settings Button (Left) + Coins, Total Score & Mute (Right) */}
            <div className="relative flex flex-wrap items-center justify-between gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={() => goToScreen('profile')}
                title="Buka Profil & Pengaturan"
                className="group flex items-center gap-2.5 bg-[#09090B]/95 hover:bg-[#1E143B] border-[3px] border-white hover:border-[#22D3EE] px-2.5 sm:px-3.5 py-1.5 -skew-x-6 shadow-[4px_4px_0px_#EC4899] transition-colors cursor-pointer text-left"
              >
                <img
                  src="/assets/aistudio/__c8dbe316.jpeg"
                  alt="Avatar Profil"
                  className="skew-x-6 w-8 h-8 sm:w-10 sm:h-10 [@media(max-height:500px)]:w-8 [@media(max-height:500px)]:h-8 rounded-md object-cover border-2 border-[#22D3EE] shrink-0"
                />
                <div className="skew-x-6 pr-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-display text-xs sm:text-sm font-black tracking-wide text-white uppercase">
                      {profile.name}
                    </span>
                    <Settings className="w-3.5 h-3.5 text-[#22D3EE] group-hover:rotate-45 transition-transform" />
                  </div>
                  <p className="font-mono-num text-[10px] sm:text-xs font-extrabold text-[#F43F5E]">
                    LVL {playerLevel} · PROFIL &amp; SETELAN
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 bg-white border-[3px] border-[#09090B] px-3 py-1 -skew-x-12 shadow-[4px_4px_0px_#09090B]">
                  <span className="skew-x-12 flex items-center gap-1.5 font-display font-black text-sm sm:text-base text-[#09090B] font-mono-num">
                    <span className="w-5 h-5 rounded-full bg-[#FBBF24] border-2 border-[#09090B] flex items-center justify-center">
                      <Coins className="w-3 h-3 text-[#09090B]" />
                    </span>
                    {profile.coins.toLocaleString('id-ID')}
                  </span>
                </div>

                <div className="hidden sm:flex items-center gap-1.5 bg-white border-[3px] border-[#09090B] px-3 py-1 -skew-x-12 shadow-[4px_4px_0px_#09090B]">
                  <span className="skew-x-12 flex items-center gap-1.5 font-display font-black text-sm sm:text-base text-[#09090B] font-mono-num">
                    <Trophy className="w-4 h-4 text-[#EC4899]" />
                    {profile.totalScore.toLocaleString('id-ID')}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    sfxEngine.playUiClick();
                    setIsMuted((m) => !m);
                  }}
                  aria-label={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
                  className="p-2 bg-[#09090B]/95 border-[3px] border-white text-white hover:border-[#22D3EE] -skew-x-6 shadow-[3px_3px_0px_#09090B] cursor-pointer"
                >
                  <span className="skew-x-6 block">
                    {isMuted ? (
                      <VolumeX className="w-4 h-4 sm:w-5 sm:h-5" />
                    ) : (
                      <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    )}
                  </span>
                </button>
              </div>
            </div>

            {/* MIDDLE HERO ROW: Left Title + Right 4 Stacked Comic Buttons (AUDIO & PANDUAN Removed) */}
            <div className="relative flex flex-row items-center justify-between gap-4 my-auto">
              <div className="pointer-events-auto max-w-[46%] sm:max-w-md space-y-1.5 sm:space-y-2">
                <h1 className="font-display font-black italic uppercase leading-[0.86] tracking-tight select-none -skew-x-6">
                  <span className="block text-4xl sm:text-6xl lg:text-8xl [@media(max-height:500px)]:text-4xl text-white comic-outline-lg">
                    DUTA
                  </span>
                  <span className="block text-4xl sm:text-6xl lg:text-8xl [@media(max-height:500px)]:text-4xl text-[#22D3EE] comic-outline-lg">
                    DANCE
                  </span>
                </h1>
                <div className="inline-block -skew-x-6 bg-[#09090B]/95 border-2 border-white px-2.5 sm:px-3.5 py-1 shadow-[3px_3px_0px_#EC4899]">
                  <p className="skew-x-6 text-[9px] sm:text-xs font-extrabold uppercase tracking-wider text-white">
                    3D Rhythm Dance &amp; Guitar Concert
                  </p>
                </div>
                {profile.equippedStageLightId && (
                  <div className="block">
                    <span className="inline-flex items-center gap-1.5 -skew-x-6 bg-[#A855F7] border-2 border-[#09090B] px-2.5 py-0.5 text-[10px] font-black text-white">
                      <Sparkles className="w-3 h-3 skew-x-6" />
                      <span className="skew-x-6">Cahaya Konser Aktif</span>
                    </span>
                  </div>
                )}
              </div>

              {/* Right Column: START, KARAKTER, PILIH LAGU, TOKO */}
              <nav className="pointer-events-auto flex flex-col gap-2 sm:gap-3 [@media(max-height:500px)]:gap-1.5 w-[205px] sm:w-[275px] lg:w-[300px] shrink-0">
                <button
                  type="button"
                  onClick={handleQuickStart}
                  disabled={startingQuickPlay}
                  className="relative overflow-hidden -skew-x-12 border-[3px] sm:border-[4px] border-[#09090B] bg-[#22D3EE] hover:bg-[#38BDF8] py-2 sm:py-3 [@media(max-height:500px)]:py-1.5 px-4 shadow-[5px_5px_0px_#09090B] active:translate-y-0.5 transition-all cursor-pointer"
                >
                  <span aria-hidden="true" className="absolute inset-0 halftone-dots opacity-35" />
                  <span className="relative skew-x-12 flex items-center justify-center gap-2 font-display text-lg sm:text-2xl [@media(max-height:500px)]:text-base font-black italic tracking-wide text-white comic-outline-md">
                    <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-current" />
                    {startingQuickPlay ? 'MEMUAT...' : 'START'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    getOrCreateAudioCtx();
                    goToScreen('characters');
                  }}
                  className="relative overflow-hidden -skew-x-12 border-[3px] sm:border-[4px] border-[#09090B] bg-[#FF5E7E] hover:bg-[#F43F5E] py-2 sm:py-2.5 [@media(max-height:500px)]:py-1.5 px-4 shadow-[5px_5px_0px_#09090B] active:translate-y-0.5 transition-all cursor-pointer"
                >
                  <span aria-hidden="true" className="absolute inset-0 halftone-dots opacity-30" />
                  <span className="relative skew-x-12 flex items-center justify-center gap-2 font-display text-base sm:text-xl [@media(max-height:500px)]:text-sm font-black italic tracking-wide text-white comic-outline-md">
                    <Users className="w-4 h-4" />
                    KARAKTER
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    getOrCreateAudioCtx();
                    goToScreen('songs');
                  }}
                  className="relative overflow-hidden -skew-x-12 border-[3px] sm:border-[4px] border-[#09090B] bg-white hover:bg-[#F1F5F9] py-2 sm:py-2.5 [@media(max-height:500px)]:py-1.5 px-4 shadow-[5px_5px_0px_#09090B] active:translate-y-0.5 transition-all cursor-pointer"
                >
                  <span aria-hidden="true" className="absolute inset-0 halftone-dots opacity-20" />
                  <span className="relative skew-x-12 flex items-center justify-center gap-2 font-display text-base sm:text-xl [@media(max-height:500px)]:text-sm font-black italic tracking-wide text-[#09090B]">
                    <Music2 className="w-4 h-4 text-[#EC4899]" />
                    PILIH LAGU
                  </span>
                </button>

                <button
                  type="button"
                  onClick={openShopModal}
                  className="relative overflow-hidden -skew-x-12 border-[3px] sm:border-[4px] border-[#09090B] bg-[#FDE047] hover:bg-[#FACC15] py-2 sm:py-2.5 [@media(max-height:500px)]:py-1.5 px-4 shadow-[5px_5px_0px_#09090B] active:translate-y-0.5 transition-all cursor-pointer"
                >
                  <span aria-hidden="true" className="absolute inset-0 halftone-dots opacity-30" />
                  <span className="relative skew-x-12 flex items-center justify-center gap-2">
                    <ShoppingBag className="w-4 h-4 text-[#09090B]" />
                    <span className="font-display text-base sm:text-xl [@media(max-height:500px)]:text-sm font-black italic tracking-wide text-[#09090B]">
                      TOKO
                    </span>
                    <span className="bg-[#EC4899] border-2 border-[#09090B] px-1.5 py-0.5 text-[9px] font-black text-white uppercase">
                      NEW
                    </span>
                  </span>
                </button>
              </nav>
            </div>

            {/* BOTTOM BAR: 3 Mini Crew Cards + Selected Song Pill */}
            <div className="relative flex flex-wrap items-end justify-between gap-2 pointer-events-auto">
              <div className="flex items-center gap-2 [@media(max-height:460px)]:hidden">
                {CHARACTER_OPTIONS.slice(0, 3).map((crew) => (
                  <button
                    key={crew.id}
                    type="button"
                    onClick={() => {
                      setCharacter(crew.id);
                      getOrCreateAudioCtx();
                      goToScreen('characters');
                    }}
                    className="-skew-x-6 bg-[#09090B]/95 border-[2px] border-white hover:border-[#22D3EE] p-1 w-16 sm:w-20 shadow-[3px_3px_0px_#09090B] transition-colors cursor-pointer"
                  >
                    <div
                      className={`skew-x-6 h-8 sm:h-10 rounded-sm bg-gradient-to-br ${crew.bgTint} flex items-center justify-center border border-white/30`}
                    >
                      {crew.hasGuitar ? (
                        <Guitar className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                      ) : (
                        <Sparkles className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                      )}
                    </div>
                    <p className="skew-x-6 font-display text-[10px] font-black uppercase text-white text-center mt-0.5 truncate">
                      {crew.name}
                    </p>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => goToScreen('songs')}
                className="-skew-x-6 inline-flex items-center gap-2 bg-[#09090B]/90 border-2 border-white px-3 py-1.5 text-[11px] font-extrabold text-white hover:border-[#22D3EE] cursor-pointer max-w-[260px] ml-auto"
              >
                <Music2 className="w-3.5 h-3.5 text-[#22D3EE] skew-x-6 shrink-0" />
                <span className="skew-x-6 truncate">{selectedTrack.title}</span>
              </button>
            </div>
          </motion.div>
        )}

        {/* ================================================================= */}
        {/* SCREEN 2: CHARACTER SELECT (ORIGINAL MODELS + NO CUSTOMIZE)       */}
        {/* ================================================================= */}
        {screen === 'characters' && (
          <motion.div
            key="screen-characters"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-20 w-full h-full flex flex-col justify-between p-3 sm:p-6 lg:p-8 [@media(max-height:500px)]:p-2.5 pointer-events-none"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 crimson-speedlines"
            />

            {/* Top Header */}
            <div className="relative flex items-center justify-between gap-3 pointer-events-auto">
              <div className="flex items-center gap-3">
                <div className="hidden sm:block w-24 h-4 -skew-x-12 bg-gradient-to-r from-[#DC2626] to-transparent border-l-4 border-white" />
                <h2 className="font-display text-2xl sm:text-4xl [@media(max-height:500px)]:text-xl font-black italic tracking-tight text-white comic-outline-md">
                  Character Select
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openShopModal}
                  className="-skew-x-12 border-2 border-[#09090B] bg-[#FDE047] hover:bg-[#FACC15] px-3 py-1.5 text-xs font-black text-[#09090B] shadow-[3px_3px_0px_#000000] cursor-pointer"
                >
                  <span className="skew-x-12 inline-flex items-center gap-1.5">
                    <ShoppingBag className="w-3.5 h-3.5" />
                    TOKO ITEM
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sfxEngine.playUiClick();
                    setPreviewMoveSeq((n) => n + 1);
                  }}
                  className="-skew-x-12 border-2 border-white bg-[#DC2626] hover:bg-[#B91C1C] px-3.5 py-1.5 text-xs font-extrabold text-white shadow-[3px_3px_0px_#000000] cursor-pointer"
                >
                  <span className="skew-x-12 inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Tes Joget &amp; Gitar
                  </span>
                </button>
              </div>
            </div>

            {/* Center Slanted Character Cards */}
            <div className="relative flex flex-col items-center pointer-events-auto my-auto">
              <div className="grid grid-cols-4 gap-2 sm:gap-4 max-w-2xl w-full justify-items-center">
                {CHARACTER_OPTIONS.map((char, idx) => {
                  const active = character === char.id;
                  const charEquip =
                    char.id !== 'trio' ? profile.equippedByChar[char.id] : null;
                  const equipCount = charEquip
                    ? Number(Boolean(charEquip.guitarId)) +
                      Number(Boolean(charEquip.headphoneId)) +
                      Number(Boolean(charEquip.patternId))
                    : 0;
                  return (
                    <button
                      key={char.id}
                      type="button"
                      onClick={() => {
                        sfxEngine.playUiClick();
                        setCharacter(char.id);
                      }}
                      style={{
                        transform: `skewY(${idx < 2 ? -3 : 3}deg)`,
                      }}
                      className={`relative w-full max-w-[145px] h-24 sm:h-36 [@media(max-height:500px)]:h-24 bg-[#09090B]/95 border-[3px] transition-all cursor-pointer overflow-hidden flex flex-col justify-between p-1.5 sm:p-2.5 ${
                        active
                          ? 'border-[#22D3EE] shadow-[0_0_24px_rgba(34,211,238,0.6)] scale-105'
                          : 'border-[#DC2626] hover:border-white opacity-90 hover:opacity-100'
                      }`}
                    >
                      {equipCount > 0 && (
                        <span className="absolute top-1.5 right-1.5 bg-[#FDE047] border border-[#09090B] text-[#09090B] text-[9px] font-black px-1">
                          {equipCount} ITEM
                        </span>
                      )}
                      <div
                        className={`w-full flex-1 rounded-sm bg-gradient-to-br ${char.bgTint} flex flex-col items-center justify-center border border-white/25`}
                      >
                        {char.hasGuitar || charEquip?.guitarId ? (
                          <Guitar className="w-6 h-6 sm:w-8 sm:h-8 text-white drop-shadow" />
                        ) : (
                          <Users className="w-6 h-6 sm:w-8 sm:h-8 text-white drop-shadow" />
                        )}
                        <span className="text-[8px] sm:text-[9px] font-mono-num font-bold text-white/95 tracking-widest mt-0.5 hidden sm:block">
                          {char.tag}
                        </span>
                      </div>
                      <p className="font-display text-xs sm:text-sm font-black text-white uppercase tracking-wide text-center mt-1 truncate">
                        {char.name}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Bar: BACK (left), Character Name Ribbon (center), CONTINUE (right) */}
            <div className="relative flex items-end justify-between gap-3 pointer-events-auto">
              <button
                type="button"
                onClick={() => goToScreen('menu')}
                className="-skew-x-12 border-2 border-white bg-[#09090B]/95 hover:bg-[#DC2626] px-4 sm:px-7 py-2 sm:py-2.5 text-white font-display font-black text-xs sm:text-sm tracking-widest uppercase shadow-[4px_4px_0px_#000000] transition-colors cursor-pointer"
              >
                <span className="skew-x-12 inline-flex items-center gap-1.5">
                  <ArrowLeft className="w-4 h-4" />
                  BACK
                </span>
              </button>

              <div className="-skew-x-12 bg-gradient-to-r from-[#DC2626] to-[#7F1D1D] border-b-[3px] border-white px-5 sm:px-8 py-1.5 sm:py-2 shadow-[5px_5px_0px_#000000] text-center">
                <div className="skew-x-12">
                  <p className="font-display text-base sm:text-2xl [@media(max-height:500px)]:text-base font-black text-white leading-none">
                    {activeCharOption.name}
                  </p>
                  <p className="text-[10px] sm:text-xs font-semibold text-white/90 mt-0.5">
                    {activeCharOption.role}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => goToScreen('songs')}
                className="-skew-x-12 border-2 border-white bg-[#09090B]/95 hover:bg-[#22D3EE] hover:text-[#09090B] px-4 sm:px-7 py-2 sm:py-2.5 text-white font-display font-black text-xs sm:text-sm tracking-widest uppercase shadow-[4px_4px_0px_#000000] transition-colors cursor-pointer"
              >
                <span className="skew-x-12 inline-flex items-center gap-1.5">
                  PILIH LAGU
                  <ArrowRight className="w-4 h-4" />
                </span>
              </button>
            </div>
          </motion.div>
        )}

        {/* ================================================================= */}
        {/* SCREEN 3: SONG SELECT (COMIC-POP ARCADE + HP LANDSCAPE)           */}
        {/* ================================================================= */}
        {screen === 'songs' && (
          <motion.div
            key="screen-songs"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-20 w-full h-full flex flex-col [@media(orientation:landscape)]:flex-row lg:flex-row justify-between pointer-events-none"
          >
            {/* Left Concert Stage Area + Profile & Total Rekor */}
            <div className="flex-1 flex flex-col justify-between p-3 sm:p-5 [@media(max-height:500px)]:p-2.5 min-h-[28dvh] [@media(orientation:landscape)]:min-h-0">
              <div className="flex flex-wrap items-center justify-between gap-2 pointer-events-auto">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => goToScreen('menu')}
                    className="-skew-x-12 inline-flex items-center gap-1.5 px-3 py-1.5 border-[3px] border-[#09090B] bg-white hover:bg-[#F1F5F9] text-[#09090B] text-xs font-black shadow-[4px_4px_0px_#09090B] cursor-pointer"
                  >
                    <span className="skew-x-12 inline-flex items-center gap-1">
                      <ArrowLeft className="w-3.5 h-3.5" />
                      MENU
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => goToScreen('characters')}
                    className="-skew-x-12 inline-flex items-center gap-1.5 px-3 py-1.5 border-[3px] border-[#09090B] bg-[#FF5E7E] hover:bg-[#F43F5E] text-white text-xs font-black shadow-[4px_4px_0px_#09090B] cursor-pointer"
                  >
                    <span className="skew-x-12 inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {activeCharOption.name.toUpperCase()}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={openShopModal}
                  className="-skew-x-12 inline-flex items-center gap-1.5 px-3 py-1.5 border-[3px] border-[#09090B] bg-[#FDE047] hover:bg-[#FACC15] text-xs font-black text-[#09090B] shadow-[4px_4px_0px_#09090B] cursor-pointer"
                >
                  <span className="skew-x-12 inline-flex items-center gap-1.5">
                    <ShoppingBag className="w-3.5 h-3.5" />
                    TOKO
                  </span>
                </button>
              </div>

              {/* Bottom-Left Comic-Pop Profile & Total Rekor Card (click name -> Profile Screen) */}
              <div className="pointer-events-auto bg-[#09090B]/95 border-[3px] border-white p-3 sm:p-4 [@media(max-height:500px)]:p-2.5 text-white max-w-md -skew-x-3 shadow-[6px_6px_0px_#EC4899] space-y-2">
                <div className="skew-x-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => goToScreen('profile')}
                    className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90 cursor-pointer"
                  >
                    <img
                      src="/assets/aistudio/__c8dbe316.jpeg"
                      alt="Profil"
                      className="w-9 h-9 sm:w-11 sm:h-11 [@media(max-height:500px)]:w-8 [@media(max-height:500px)]:h-8 rounded-md object-cover border-2 border-[#22D3EE] shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
                        <p className="font-display text-xs sm:text-sm font-black uppercase truncate">
                          {profile.name}
                        </p>
                      </div>
                      <p className="text-[10px] sm:text-[11px] font-mono-num text-[#FDE047] font-bold">
                        LVL {playerLevel} · {profile.coins.toLocaleString('id-ID')} Koin
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      sfxEngine.playUiClick();
                      setPreviewMoveSeq((n) => n + 1);
                    }}
                    className="-skew-x-6 px-2.5 py-1 border-2 border-[#09090B] bg-[#22D3EE] hover:bg-[#38BDF8] text-[#09090B] text-[10px] sm:text-xs font-black cursor-pointer shrink-0"
                  >
                    <span className="skew-x-6 block">Tes Joget</span>
                  </button>
                </div>

                <div className="skew-x-3 grid grid-cols-4 gap-2 pt-2 border-t border-white/15 font-mono-num">
                  <div>
                    <span className="block text-[8px] sm:text-[9px] uppercase text-white/60">
                      Total Rekor
                    </span>
                    <span className="text-xs sm:text-sm font-black text-[#22D3EE]">
                      {profile.totalScore.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[8px] sm:text-[9px] uppercase text-white/60">
                      Terbaik
                    </span>
                    <span className="text-xs sm:text-sm font-black text-[#FDE047]">
                      {profile.bestScore.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[8px] sm:text-[9px] uppercase text-white/60">
                      Combo
                    </span>
                    <span className="text-xs sm:text-sm font-black text-[#FF5E7E]">
                      {profile.bestCombo}x
                    </span>
                  </div>
                  <div>
                    <span className="block text-[8px] sm:text-[9px] uppercase text-white/60">
                      Main
                    </span>
                    <span className="text-xs sm:text-sm font-black text-white">
                      {profile.songsPlayed}x
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Dark Comic-Pop Song Console */}
            <aside
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={handleDrop}
              className={`pointer-events-auto w-full [@media(orientation:landscape)]:w-[52%] [@media(orientation:landscape)]:max-w-[490px] lg:w-[470px] xl:w-[500px] h-[68dvh] [@media(orientation:landscape)]:h-full lg:h-full bg-[#120B24]/95 border-t-[4px] [@media(orientation:landscape)]:border-t-0 [@media(orientation:landscape)]:border-l-[4px] lg:border-t-0 lg:border-l-[4px] border-[#09090B] p-3.5 sm:p-5 [@media(max-height:500px)]:p-3 flex flex-col gap-2.5 sm:gap-3 overflow-y-auto duta-scroll ${
                isDraggingFile ? 'bg-[#251547]' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="-skew-x-6 bg-[#22D3EE] border-[3px] border-[#09090B] px-3 py-1 shadow-[3px_3px_0px_#09090B]">
                  <h2 className="skew-x-6 font-display text-sm sm:text-lg font-black italic uppercase text-[#09090B]">
                    PILIH LAGU &amp; REKOR
                  </h2>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      sfxEngine.playUiClick();
                      scanMusicFolder(false);
                    }}
                    title="Muat ulang folder public/music"
                    className="p-2 border-2 border-white/80 bg-[#09090B] hover:border-[#22D3EE] text-white cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${folderScanning ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sfxEngine.playUiClick();
                      fileInputRef.current?.click();
                    }}
                    className="-skew-x-6 inline-flex items-center gap-1.5 px-3 py-1.5 border-[2px] border-[#09090B] bg-[#FF5E7E] hover:bg-[#F43F5E] text-white text-xs font-black shadow-[3px_3px_0px_#09090B] cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5 skew-x-6" />
                    <span className="skew-x-6">Unggah Audio</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".mp3,.ogg,.wav,.m4a,.flac,audio/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-1 bg-[#09090B] border border-white/20">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'folder', label: `Folder (${folderTracks.length})` },
                      { id: 'builtin', label: 'Bawaan' },
                      { id: 'upload', label: `Lokal (${uploadedTracks.length})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        sfxEngine.playUiClick();
                        setMusicTab(tab.id);
                      }}
                      className={`px-2 py-1 text-[10px] sm:text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                        musicTab === tab.id
                          ? 'bg-[#22D3EE] text-[#09090B]'
                          : 'text-white/75 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono-num text-white/65">
                  <FolderOpen className="w-3.5 h-3.5 text-[#FDE047]" />
                  public/music/
                </span>
              </div>

              <div className="flex-1 min-h-[100px] overflow-y-auto duta-scroll space-y-2 pr-1">
                {filteredTracks.length === 0 ? (
                  <div className="h-full min-h-[90px] flex flex-col items-center justify-center text-center p-4 border-2 border-dashed border-white/25 bg-[#09090B]/60">
                    <p className="text-xs font-bold text-white">Belum ada file di tab ini</p>
                    <p className="text-[11px] text-white/65 mt-1">
                      Tarik &amp; lepas MP3/OGG/WAV ke sini atau masukkan ke public/music/
                    </p>
                  </div>
                ) : (
                  filteredTracks.map((track) => {
                    const active = track.id === selectedTrack.id;
                    const isPreviewingThis = previewPlaying && previewTrackId === track.id;
                    const isEmpty = track.sizeBytes === 0;
                    const rec = profile.records[track.id];
                    return (
                      <button
                        key={track.id}
                        type="button"
                        onClick={() => {
                          sfxEngine.playUiClick();
                          setSelectedTrackId(track.id);
                          if (autoPreviewEnabled && !isEmpty) {
                            playChorusPreviewForTrack(track);
                          }
                        }}
                        onMouseEnter={() => {
                          if (!autoPreviewEnabled || isEmpty) return;
                          if (previewPlaying && previewTrackId === track.id) return;
                          if (hoverPreviewTimerRef.current !== null) {
                            window.clearTimeout(hoverPreviewTimerRef.current);
                          }
                          hoverPreviewTimerRef.current = window.setTimeout(() => {
                            playChorusPreviewForTrack(track);
                          }, 220);
                        }}
                        onMouseLeave={() => {
                          if (hoverPreviewTimerRef.current !== null) {
                            window.clearTimeout(hoverPreviewTimerRef.current);
                            hoverPreviewTimerRef.current = null;
                          }
                        }}
                        className={`w-full text-left px-3 py-2 border-2 flex items-center justify-between gap-2.5 transition-all cursor-pointer ${
                          active
                            ? 'border-[#22D3EE] bg-[#1E143B] shadow-[3px_3px_0px_#22D3EE]'
                            : isPreviewingThis
                              ? 'border-[#FF5E7E] bg-[#1A1033]'
                              : 'border-white/15 bg-[#09090B]/80 hover:border-white/50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 border-2 border-[#09090B] flex items-center justify-center shrink-0 ${
                              isEmpty
                                ? 'bg-red-900 text-red-200'
                                : isPreviewingThis
                                  ? 'bg-[#FF5E7E] text-white'
                                  : active
                                    ? 'bg-[#22D3EE] text-[#09090B]'
                                    : 'bg-[#251845] text-white'
                            }`}
                          >
                            {isPreviewingThis ? (
                              <Volume2 className="w-4 h-4 animate-pulse" />
                            ) : (
                              <Music2 className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-xs sm:text-sm text-white truncate">
                              {track.title}
                            </p>
                            <p
                              className={`text-[10px] sm:text-[11px] truncate ${
                                isEmpty
                                  ? 'text-red-400 font-semibold'
                                  : isPreviewingThis
                                    ? 'text-[#FDE047] font-bold'
                                    : 'text-white/60'
                              }`}
                            >
                              {isPreviewingThis
                                ? `Cuplikan Reff · ${previewSecondsLeft}d`
                                : track.subtitle}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          {rec ? (
                            <span className="font-mono-num inline-block px-1.5 py-0.5 bg-[#FDE047] border border-[#09090B] text-[#09090B] text-[10px] font-black">
                              {rec.bestGrade} · {rec.bestScore.toLocaleString('id-ID')}
                            </span>
                          ) : (
                            <span className="font-mono-num text-[10px] font-extrabold text-white/55">
                              {track.ext}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="p-2.5 sm:p-3 border-2 border-white/20 bg-[#09090B]/90">
                {loadingTrack ? (
                  <p className="text-xs font-bold text-[#22D3EE] py-2 text-center">
                    Menganalisis ketukan lagu &amp; menyusun 3 panah...
                  </p>
                ) : trackError ? (
                  <p className="text-xs font-semibold text-red-400 py-1 text-center leading-relaxed">
                    {trackError}
                  </p>
                ) : chart ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                      <div className="flex items-center gap-2 text-[11px] font-mono-num font-bold text-white">
                        <span className="text-[#22D3EE]">{chart.bpm} BPM</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatClock(chart.duration)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#FDE047]">{chart.notes.length} Panah</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            sfxEngine.playUiClick();
                            setAutoPreviewEnabled((v) => !v);
                          }}
                          title="Putar otomatis cuplikan reff 10 detik saat klik/hover lagu"
                          className={`px-2 py-1 border text-[10px] font-extrabold cursor-pointer whitespace-nowrap ${
                            autoPreviewEnabled
                              ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]'
                              : 'border-white/25 bg-[#09090B] text-white/60'
                          }`}
                        >
                          Auto Reff {autoPreviewEnabled ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          onClick={toggleSongPreview}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-white/40 bg-[#1E143B] hover:border-[#22D3EE] text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                        >
                          {previewPlaying && previewTrackId === selectedTrack.id ? (
                            <>
                              <Pause className="w-3 h-3 text-[#FF5E7E]" /> Stop ({previewSecondsLeft}d)
                            </>
                          ) : (
                            <>
                              <Headphones className="w-3 h-3 text-[#22D3EE]" /> Reff 10d
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="h-6 sm:h-7 flex items-end gap-[2px]">
                      {chart.waveform.map((val, idx) => (
                        <div
                          key={idx}
                          className="flex-1 rounded-xs bg-gradient-to-t from-[#FF5E7E] to-[#22D3EE]"
                          style={{ height: `${Math.round(val * 100)}%` }}
                        />
                      ))}
                    </div>
                  </>
                ) : null}
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs sm:text-sm font-black uppercase tracking-wide text-white">
                    Level
                  </span>
                  <div className="flex items-center gap-1 p-1 bg-[#09090B] border border-white/20">
                    {DIFFICULTY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          sfxEngine.playUiClick();
                          setDifficulty(opt.id);
                        }}
                        title={opt.hint}
                        className={`px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                          difficulty === opt.id
                            ? 'bg-[#FF5E7E] text-white'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={startGame}
                  disabled={loadingTrack || !chart}
                  className="relative overflow-hidden -skew-x-6 w-full py-2.5 sm:py-3 px-6 border-[3px] border-[#09090B] bg-[#FDE047] hover:bg-[#FACC15] disabled:opacity-45 text-[#09090B] shadow-[5px_5px_0px_#09090B] font-display text-base sm:text-lg font-black italic tracking-wide transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <span aria-hidden="true" className="absolute inset-0 halftone-dots opacity-30" />
                  <span className="relative skew-x-6 inline-flex items-center gap-2">
                    <Play className="w-5 h-5 fill-current" />
                    MULAI DANCE!
                  </span>
                </button>
              </div>
            </aside>
          </motion.div>
        )}

        {/* ================================================================= */}
        {/* SCREEN 4: PROFILE & SETTINGS SCREEN (DARI HEADER DANCER DUTA)     */}
        {/* ================================================================= */}
        {screen === 'profile' && (
          <motion.div
            key="screen-profile"
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-20 w-full h-full flex flex-col justify-between p-3 sm:p-6 lg:p-8 bg-[#0E081F]/80 overflow-y-auto duta-scroll"
          >
            {/* Header Bar */}
            <div className="flex items-center justify-between gap-3 max-w-5xl w-full mx-auto">
              <button
                type="button"
                onClick={() => goToScreen('menu')}
                className="-skew-x-12 inline-flex items-center gap-1.5 px-4 py-2 border-[3px] border-[#09090B] bg-white hover:bg-[#F1F5F9] text-[#09090B] text-xs font-black shadow-[4px_4px_0px_#09090B] cursor-pointer"
              >
                <span className="skew-x-12 inline-flex items-center gap-1.5">
                  <ArrowLeft className="w-4 h-4" />
                  KEMBALI KE MENU
                </span>
              </button>

              <div className="-skew-x-12 bg-[#22D3EE] border-[3px] border-[#09090B] px-4 py-1.5 shadow-[4px_4px_0px_#09090B]">
                <h2 className="skew-x-12 font-display text-sm sm:text-xl font-black italic text-[#09090B]">
                  PROFIL &amp; PENGATURAN
                </h2>
              </div>
            </div>

            {/* 2-Column Responsive Content Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-5xl w-full mx-auto my-auto py-3">
              {/* Left Card: Profil, Nama, Rekor & Loadout Karakter */}
              <div className="bg-[#160F2E] border-[4px] border-[#09090B] p-4 sm:p-5 shadow-[7px_7px_0px_#09090B] space-y-4">
                <div className="flex items-center gap-3.5">
                  <img
                    src="/assets/aistudio/__c8dbe316.jpeg"
                    alt="Avatar"
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-md object-cover border-[3px] border-[#22D3EE] shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <label className="block text-[10px] font-bold text-[#22D3EE] uppercase tracking-wider mb-1">
                      Nama Pemain
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={nameDraft}
                        maxLength={18}
                        onChange={(e) => setNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitPlayerName();
                        }}
                        className="w-full bg-[#09090B] border-2 border-white/25 focus:border-[#22D3EE] px-2.5 py-1.5 text-sm font-black text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={commitPlayerName}
                        className="px-3 py-1.5 border-2 border-[#09090B] bg-[#FDE047] hover:bg-[#FACC15] text-[#09090B] text-xs font-black cursor-pointer shrink-0 inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Simpan
                      </button>
                    </div>
                    {nameSavedBanner && (
                      <p className="text-[11px] font-bold text-[#22D3EE] mt-1">
                        Nama berhasil diperbarui!
                      </p>
                    )}
                  </div>
                </div>

                {/* Stats Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#09090B] border-2 border-white/15 p-3 font-mono-num">
                  <div>
                    <span className="block text-[9px] text-white/60 uppercase">Level</span>
                    <span className="text-base font-black text-[#FF5E7E]">LVL {playerLevel}</span>
                  </div>
                  <div>
                    <span className="block text-[9px] text-white/60 uppercase">Koin</span>
                    <span className="text-base font-black text-[#FDE047]">
                      {profile.coins.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[9px] text-white/60 uppercase">Total Skor</span>
                    <span className="text-base font-black text-[#22D3EE]">
                      {profile.totalScore.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[9px] text-white/60 uppercase">Best Combo</span>
                    <span className="text-base font-black text-white">{profile.bestCombo}x</span>
                  </div>
                </div>

                {/* Per-Character Loadout Summary */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-white/80">
                      Item Terpasang Per Karakter
                    </span>
                    <button
                      type="button"
                      onClick={openShopModal}
                      className="text-[11px] font-black text-[#FDE047] hover:underline cursor-pointer"
                    >
                      Buka Toko →
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {SINGLE_CHAR_TABS.map((c) => {
                      const l = profile.equippedByChar[c.id];
                      const count =
                        Number(Boolean(l.guitarId)) +
                        Number(Boolean(l.headphoneId)) +
                        Number(Boolean(l.patternId));
                      return (
                        <div
                          key={c.id}
                          className="bg-[#09090B]/90 border-2 border-white/15 p-2 text-center"
                        >
                          <p
                            className="font-display text-xs font-black uppercase"
                            style={{ color: c.accent }}
                          >
                            {c.label}
                          </p>
                          <p className="text-[10px] font-mono-num text-white/75 mt-0.5">
                            {count > 0 ? `${count} Item Aktif` : 'Standar'}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Card: Pengaturan Audio SFX + Panduan */}
              <div className="bg-[#160F2E] border-[4px] border-[#09090B] p-4 sm:p-5 shadow-[7px_7px_0px_#09090B] space-y-4">
                <div className="flex items-center justify-between">
                  <div className="-skew-x-6 bg-[#F59E0B] border-2 border-[#09090B] px-3 py-1">
                    <h3 className="skew-x-6 font-display text-sm font-black italic text-[#09090B] flex items-center gap-1.5">
                      <Sliders className="w-4 h-4" />
                      PENGATURAN AUDIO &amp; SFX
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMuted((m) => !m);
                      sfxEngine.playUiClick();
                    }}
                    className="px-3 py-1 border-2 border-white/30 bg-[#09090B] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {isMuted ? (
                      <>
                        <VolumeX className="w-3.5 h-3.5 text-[#FF5E7E]" /> Bisu
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-[#22D3EE]" /> Aktif
                      </>
                    )}
                  </button>
                </div>

                <div className="space-y-3 bg-[#09090B]/90 border-2 border-white/15 p-3.5">
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>Volume Musik</span>
                      <span className="font-mono-num text-[#FF5E7E]">
                        {Math.round(musicVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={musicVolume}
                      onChange={(e) => setMusicVolume(Number(e.target.value))}
                      className="w-full accent-[#FF5E7E] cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>Volume Efek SFX</span>
                      <span className="font-mono-num text-[#22D3EE]">
                        {Math.round(sfxVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={sfxVolume}
                      onChange={(e) => setSfxVolume(Number(e.target.value))}
                      onMouseUp={() => sfxEngine.playHit('perfect')}
                      onTouchEnd={() => sfxEngine.playHit('perfect')}
                      className="w-full accent-[#22D3EE] cursor-pointer"
                    />
                  </div>
                </div>

                {/* Panduan Ringkas */}
                <div className="space-y-2 bg-[#09090B]/90 border-2 border-white/15 p-3.5 text-xs text-white/85 leading-relaxed">
                  <p className="font-display font-black text-[#22D3EE] flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4" />
                    CARA BERMAIN 3 PANAH
                  </p>
                  <p>
                    Tekan <span className="font-mono-num font-bold text-white">← ↓ →</span>,{' '}
                    <span className="font-mono-num font-bold text-white">A S D</span>, atau tap
                    area layar bawah (mendukung multi-sentuh Double Tap &amp; Hold Note{' '}
                    <strong className="text-[#FDE047]">TAHAN +150</strong>).{' '}
                    <strong className="text-[#FDE047]">PERFECT +300</strong> ·{' '}
                    <strong className="text-[#38BDF8]">BAGUS +200</strong> ·{' '}
                    <strong className="text-[#FF5E7E]">GOOD +100</strong> ·{' '}
                    <strong className="text-[#EF4444]">MISS -50</strong>.
                  </p>
                  <p className="text-white/65">
                    Taruh file MP3/OGG/WAV di <span className="font-mono-num">public/music/</span>{' '}
                    atau unggah langsung di Pilih Lagu.
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* ================================================================= */}
        {/* SCREEN 5: FULLSCREEN GAMEPLAY HUD + 3-ARROW OVERLAY               */}
        {/* ================================================================= */}
        {screen === 'playing' && chart && (
          <motion.div
            key="screen-playing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 z-20"
          >
            <RhythmOverlayCanvas
              notes={activeNotes}
              bpm={chart.bpm}
              difficulty={difficulty}
              isPlaying={countdown === null}
              isPaused={isPaused}
              bonusActive={stats.danceTimeActive}
              particleStyle={activeParticleStyle}
              getAudioTime={getAudioTime}
              onJudgement={handleJudgement}
            />

            {/* Top-Left SCORE */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 sm:top-4 sm:left-5 z-20">
              <div className="-skew-x-12 bg-[#09090B]/90 border-2 border-white px-3.5 sm:px-5 py-1 sm:py-1.5 shadow-[4px_4px_0px_#09090B]">
                <div className="skew-x-12">
                  <span className="block text-[9px] sm:text-[10px] font-extrabold tracking-widest text-[#FDE047] uppercase">
                    Score
                  </span>
                  <span
                    className={`font-display text-xl sm:text-3xl font-black italic font-mono-num leading-none ${
                      stats.score < 0 ? 'text-red-400' : 'text-white'
                    }`}
                  >
                    {stats.score.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>
            </div>

            {/* Top-Center TIME LEFT + Pause */}
            <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
              <div className="bg-[#09090B]/90 border-2 border-white/90 rounded-lg px-3 py-1 text-center text-white min-w-[88px]">
                <span className="block text-[8px] sm:text-[9px] font-bold tracking-widest text-white/65 uppercase">
                  Waktu
                </span>
                <span className="font-mono-num text-xs sm:text-base font-extrabold">
                  {formatClock(remainingTime)}
                </span>
              </div>

              <button
                type="button"
                onClick={togglePause}
                disabled={countdown !== null}
                aria-label={isPaused ? 'Lanjut' : 'Jeda'}
                className="p-2 sm:p-2.5 rounded-lg bg-[#09090B]/90 border-2 border-white/90 text-white hover:bg-[#1E1B4B] cursor-pointer disabled:opacity-45"
              >
                {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
            </div>

            {/* Top-Right COMBO */}
            <div className="pointer-events-none absolute top-2.5 right-2.5 sm:top-4 sm:right-5 z-20 flex items-center gap-2">
              <div
                className={`-skew-x-12 border-2 border-white px-3.5 sm:px-5 py-1 sm:py-1.5 shadow-[4px_4px_0px_#09090B] transition-colors ${
                  stats.danceTimeActive ? 'bg-[#F59E0B]' : 'bg-[#0EA5E9]'
                }`}
              >
                <div className="skew-x-12 text-right">
                  <span className="block text-[9px] sm:text-[10px] font-extrabold tracking-widest text-white/90 uppercase">
                    Combo
                  </span>
                  <span className="font-display text-xl sm:text-3xl font-black italic font-mono-num text-white leading-none">
                    {stats.combo}
                  </span>
                </div>
              </div>
            </div>

            {/* Bonus Showtime Banner with Live Timer */}
            {stats.danceTimeActive && (
              <div className="pointer-events-none absolute top-16 sm:top-20 left-1/2 -translate-x-1/2 z-20">
                <div className="-skew-x-12 bg-[#FDE047] border-[3px] border-[#09090B] px-4 py-0.5 sm:py-1 shadow-[4px_4px_0px_#09090B]">
                  <span className="skew-x-12 inline-flex items-center gap-1.5 font-display text-[11px] sm:text-sm font-black italic text-[#09090B] whitespace-nowrap">
                    <Star className="w-3.5 h-3.5 fill-current" />
                    BONUS DANCE TIME · POIN 1.5x · {Math.ceil(stats.bonusRemainingSec)}d
                  </span>
                </div>
              </div>
            )}

            {/* Bottom-Left Bonus Bar */}
            <div className="pointer-events-none hidden md:flex flex-col items-start gap-1.5 absolute bottom-4 left-4 z-20">
              <div className="flex items-center gap-1.5 bg-[#09090B]/90 border-2 border-white rounded-md px-2.5 py-1 text-white">
                <Star className="w-4 h-4 text-[#FDE047] fill-current" />
                <span className="font-mono-num text-xs font-extrabold">
                  BONUS {stats.bonusStars}
                </span>
              </div>
              <div className="w-36 h-4 bg-[#09090B]/90 border-2 border-white rounded-md overflow-hidden -skew-x-12 p-0.5">
                <div
                  className="h-full bg-gradient-to-r from-[#22D3EE] via-[#FDE047] to-[#FF5E7E] transition-all duration-200"
                  style={{ width: `${stats.bonusCharge}%` }}
                />
              </div>
            </div>

            {/* Bottom-Right Groove Bar */}
            <div className="pointer-events-none hidden md:flex flex-col items-end gap-1 absolute bottom-4 right-4 z-20">
              <span className="font-mono-num text-[10px] font-extrabold text-white bg-[#09090B]/90 border border-white/80 rounded px-2 py-0.5">
                GROOVE {stats.health}%
              </span>
              <div className="w-44 h-4 bg-[#09090B]/90 border-2 border-white rounded-md overflow-hidden skew-x-12 p-0.5">
                <div
                  className="h-full transition-all duration-200"
                  style={{
                    width: `${stats.health}%`,
                    background:
                      stats.health > 50
                        ? 'linear-gradient(90deg, #FBBF24, #22C55E)'
                        : stats.health > 25
                          ? '#FBBF24'
                          : '#EF4444',
                  }}
                />
              </div>
            </div>

            {/* 3-2-1 Countdown */}
            {countdown !== null && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#09090B]/45">
                <motion.div
                  key={countdown}
                  initial={{ scale: 1.35, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.22 }}
                  className="-skew-x-6 bg-[#160F2E] border-[4px] border-[#09090B] px-10 py-6 text-center shadow-[8px_8px_0px_#22D3EE]"
                >
                  <div className="skew-x-6">
                    <p className="text-xs font-bold text-white/80 mb-1">
                      Tekan ← ↓ →, A S D, atau Tap Area Layar Bawah! Tahan saat ada ekor TAHAN
                    </p>
                    <p className="font-display text-6xl sm:text-7xl font-black italic text-[#FDE047] font-mono-num comic-outline-md">
                      {countdown}
                    </p>
                  </div>
                </motion.div>
              </div>
            )}

            {/* Animated Pause Popup */}
            <AnimatePresence>
              {isPaused && (
                <motion.div
                  key="pause-modal"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-30 flex items-center justify-center bg-[#09090B]/70 p-4"
                >
                  <motion.div
                    initial={{ scale: 0.88, y: 16, opacity: 0 }}
                    animate={{ scale: 1, y: 0, opacity: 1 }}
                    exit={{ scale: 0.9, y: 12, opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                    className="bg-[#160F2E] border-[4px] border-[#09090B] p-5 sm:p-6 text-center space-y-4 shadow-[8px_8px_0px_#09090B] max-w-xs w-full max-h-[92dvh] overflow-y-auto duta-scroll"
                  >
                    <div className="-skew-x-6 bg-[#FDE047] border-[3px] border-[#09090B] py-1.5 px-4 shadow-[3px_3px_0px_#09090B]">
                      <h3 className="skew-x-6 font-display text-xl font-black italic text-[#09090B]">
                        DANCE DIJEDA
                      </h3>
                    </div>
                    <div className="flex flex-col gap-2.5">
                      <button
                        type="button"
                        onClick={togglePause}
                        className="-skew-x-6 w-full py-2.5 border-[3px] border-[#09090B] bg-[#22D3EE] hover:bg-[#38BDF8] text-[#09090B] font-display font-black text-sm shadow-[4px_4px_0px_#09090B] cursor-pointer"
                      >
                        <span className="skew-x-6 block">LANJUTKAN</span>
                      </button>
                      <button
                        type="button"
                        onClick={startGame}
                        className="-skew-x-6 w-full py-2.5 border-[3px] border-[#09090B] bg-white hover:bg-[#F1F5F9] text-[#09090B] font-display font-black text-sm shadow-[4px_4px_0px_#09090B] cursor-pointer"
                      >
                        <span className="skew-x-6 block">ULANGI LAGU</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => goToScreen('songs')}
                        className="-skew-x-6 w-full py-2.5 border-[3px] border-[#09090B] bg-[#FF5E7E] hover:bg-[#F43F5E] text-white font-display font-black text-sm shadow-[4px_4px_0px_#09090B] cursor-pointer"
                      >
                        <span className="skew-x-6 block">PILIH LAGU LAIN</span>
                      </button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {/* ================================================================= */}
        {/* SCREEN 6: RESULTS SCREEN                                          */}
        {/* ================================================================= */}
        {screen === 'results' && (
          <motion.div
            key="screen-results"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            className="relative z-20 w-full h-full flex items-center justify-center p-3 sm:p-6 bg-[#09090B]/65"
          >
            <div className="bg-[#160F2E] border-[4px] border-[#09090B] p-5 sm:p-7 max-w-lg w-full max-h-[92dvh] overflow-y-auto duta-scroll shadow-[10px_10px_0px_#09090B] space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[11px] font-bold text-[#22D3EE] uppercase tracking-wider truncate">
                      {selectedTrack.title}
                    </p>
                    {lastRunReward.isNewBest && (
                      <span className="bg-[#EC4899] border border-[#09090B] text-white text-[10px] font-black px-2 py-0.5">
                        REKOR BARU!
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-black italic text-white mt-0.5">
                    SKOR AKHIR
                  </h2>
                </div>
                <div className="-skew-x-6 w-14 h-14 sm:w-16 sm:h-16 border-[3px] border-[#09090B] bg-[#FDE047] flex items-center justify-center shadow-[4px_4px_0px_#09090B] shrink-0">
                  <span className="skew-x-6 font-display text-3xl sm:text-4xl font-black italic text-[#09090B]">
                    {grade}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 p-3.5 border-2 border-white/20 bg-[#09090B]/90 font-mono-num">
                <div>
                  <p className="text-[10px] font-bold text-white/60">Skor</p>
                  <p className="text-lg sm:text-2xl font-black text-[#22D3EE]">
                    {stats.score.toLocaleString('id-ID')}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-white/60">Max Combo</p>
                  <p className="text-lg sm:text-2xl font-black text-[#FF5E7E]">{stats.maxCombo}x</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-white/60">Akurasi</p>
                  <p className="text-lg sm:text-2xl font-black text-[#FDE047]">{accuracyPct}%</p>
                </div>
              </div>

              <div className="flex items-center justify-between px-3.5 py-2 border-2 border-[#09090B] bg-[#FDE047] font-mono-num text-xs font-black text-[#09090B]">
                <span className="inline-flex items-center gap-1.5">
                  <Award className="w-4 h-4" />
                  Hadiah Selesai Lagu
                </span>
                <span className="inline-flex items-center gap-1">
                  <Coins className="w-4 h-4" />+{lastRunReward.coinsEarned} Koin (Total:{' '}
                  {profile.coins.toLocaleString('id-ID')})
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono-num text-xs sm:text-sm">
                {(['perfect', 'bagus', 'good', 'miss'] as const).map((key) => {
                  const cfg = JUDGEMENT_CONFIG[key];
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between px-3 py-2 border border-white/15 bg-[#09090B]/80"
                    >
                      <span className="font-extrabold text-xs" style={{ color: cfg.color }}>
                        {cfg.label} ({cfg.points > 0 ? `+${cfg.points}` : cfg.points})
                      </span>
                      <span className="font-black text-white">{stats[key]}</span>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={startGame}
                  className="-skew-x-6 py-2.5 px-3 border-[3px] border-[#09090B] bg-[#FDE047] hover:bg-[#FACC15] text-[#09090B] font-display font-black text-xs sm:text-sm cursor-pointer inline-flex items-center justify-center gap-1 shadow-[3px_3px_0px_#09090B]"
                >
                  <RotateCcw className="w-3.5 h-3.5 skew-x-6" />
                  <span className="skew-x-6">MAIN LAGI</span>
                </button>
                <button
                  type="button"
                  onClick={() => goToScreen('songs')}
                  className="-skew-x-6 py-2.5 px-3 border-[3px] border-[#09090B] bg-[#FF5E7E] hover:bg-[#F43F5E] text-white font-display font-black text-xs sm:text-sm cursor-pointer shadow-[3px_3px_0px_#09090B]"
                >
                  <span className="skew-x-6 block">PILIH LAGU</span>
                </button>
                <button
                  type="button"
                  onClick={() => goToScreen('menu')}
                  className="-skew-x-6 py-2.5 px-3 border-[3px] border-[#09090B] bg-white hover:bg-[#F1F5F9] text-[#09090B] font-display font-black text-xs sm:text-sm cursor-pointer inline-flex items-center justify-center gap-1 shadow-[3px_3px_0px_#09090B]"
                >
                  <Home className="w-3.5 h-3.5 skew-x-6" />
                  <span className="skew-x-6">MENU</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ===================================================================== */}
      {/* ANIMATED POPUP: TOKO DUTA (PER-CHAR TARGET + NEW ITEMS)               */}
      {/* ===================================================================== */}
      <AnimatePresence>
        {showShopModal && (
          <motion.div
            key="shop-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-[#09090B]/80 p-3 sm:p-4"
          >
            <motion.div
              key="shop-dialog"
              initial={{ scale: 0.88, y: 22, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.9, y: 14, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 25 }}
              className="bg-[#160F2E] border-[4px] border-[#09090B] p-4 sm:p-6 max-w-2xl w-full max-h-[92dvh] overflow-y-auto duta-scroll shadow-[10px_10px_0px_#09090B] space-y-3.5"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 bg-[#FDE047] border-[3px] border-[#09090B] flex items-center justify-center shrink-0">
                    <ShoppingBag className="w-5 h-5 text-[#09090B]" />
                  </div>
                  <div>
                    <h3 className="font-display text-xl sm:text-2xl font-black italic text-white leading-none">
                      TOKO DUTA
                    </h3>
                    <p className="text-[11px] sm:text-xs text-white/75 font-semibold mt-0.5">
                      Item karakter hanya dipasang ke 1 karakter yang kamu pilih di bawah!
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    sfxEngine.playUiClick();
                    setShowShopModal(false);
                  }}
                  className="p-1.5 border-2 border-white/25 bg-[#09090B] text-white hover:border-[#22D3EE] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Coins + Per-Character Target Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#09090B] border-2 border-white/20 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-white/70 mr-1">
                    Pasang ke:
                  </span>
                  {SINGLE_CHAR_TABS.map((t) => {
                    const active = shopTargetChar === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          sfxEngine.playUiClick();
                          setShopTargetChar(t.id);
                        }}
                        className={`px-2.5 py-1 text-xs font-black border-2 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#09090B] text-[#09090B]'
                            : 'border-white/20 text-white/75 hover:border-white'
                        }`}
                        style={active ? { backgroundColor: t.accent } : undefined}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                <span className="inline-flex items-center gap-1.5 text-[#FDE047] font-mono-num text-sm font-black">
                  <Coins className="w-4 h-4" />
                  {profile.coins.toLocaleString('id-ID')} Koin
                </span>
              </div>

              {/* Category Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Semua Item' },
                    { id: 'char', label: 'Aksesoris Karakter' },
                    { id: 'fx', label: 'Efek Tap & Konser' },
                    { id: 'theme', label: 'Skin Panggung' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      sfxEngine.playUiClick();
                      setShopCategory(cat.id);
                    }}
                    className={`px-2.5 py-1 text-[11px] font-black border-2 transition-colors cursor-pointer ${
                      shopCategory === cat.id
                        ? 'border-[#09090B] bg-[#FDE047] text-[#09090B]'
                        : 'border-white/20 bg-[#09090B] text-white/75 hover:border-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* Shop Item Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                {SHOP_ITEMS.filter((item) => {
                  if (shopCategory === 'char') {
                    return item.slot === 'guitar' || item.slot === 'headphone' || item.slot === 'pattern';
                  }
                  if (shopCategory === 'fx') {
                    return item.slot === 'particle' || item.slot === 'stage';
                  }
                  if (shopCategory === 'theme') {
                    return item.slot === 'stageTheme';
                  }
                  return true;
                }).map((item) => {
                  const owned = profile.ownedItems.includes(item.id);
                  const targetLoadout = profile.equippedByChar[shopTargetChar];
                  const isGlobalSlot =
                    item.slot === 'stage' ||
                    item.slot === 'particle' ||
                    item.slot === 'stageTheme';
                  const isEquippedHere =
                    item.slot === 'stage'
                      ? profile.equippedStageLightId === item.id
                      : item.slot === 'particle'
                        ? profile.equippedParticleId === item.id
                        : item.slot === 'stageTheme'
                          ? profile.equippedStageThemeId === item.id
                          : item.slot === 'guitar'
                            ? targetLoadout.guitarId === item.id
                            : item.slot === 'headphone'
                              ? targetLoadout.headphoneId === item.id
                              : item.slot === 'pattern'
                                ? targetLoadout.patternId === item.id
                                : false;

                  const canAfford = profile.coins >= item.price;

                  return (
                    <div
                      key={item.id}
                      className={`border-[3px] p-3 flex flex-col justify-between gap-2 ${
                        item.available
                          ? isEquippedHere
                            ? 'border-[#22D3EE] bg-[#1E1442] shadow-[4px_4px_0px_#22D3EE]'
                            : 'border-white/25 bg-[#1E1442]'
                          : 'border-white/15 bg-[#09090B]/75 opacity-75'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span
                            className="inline-block px-2 py-0.5 text-[10px] font-black text-[#09090B] mb-1"
                            style={{ backgroundColor: item.accent }}
                          >
                            {item.category}
                          </span>
                          <p className="font-display text-sm font-black text-white leading-snug">
                            {item.name}
                          </p>
                          <p className="text-[11px] text-white/65 mt-0.5 leading-snug">
                            {item.description}
                          </p>
                        </div>
                        {!item.available && <Lock className="w-4 h-4 text-white/40 shrink-0" />}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-white/15 font-mono-num gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#FDE047]">
                          <Coins className="w-3.5 h-3.5" />
                          {item.price === 0 ? '0 Koin (GRATIS)' : `${item.price} Koin`}
                        </span>

                        {item.available ? (
                          <button
                            type="button"
                            disabled={!owned && !canAfford}
                            onClick={() => handleShopBuyOrToggle(item.id)}
                            className={`px-2.5 py-1 border-2 border-[#09090B] text-[11px] font-black uppercase cursor-pointer inline-flex items-center gap-1 disabled:opacity-45 ${
                              isEquippedHere
                                ? 'bg-[#FF5E7E] text-white'
                                : 'bg-[#22D3EE] hover:bg-[#38BDF8] text-[#09090B]'
                            }`}
                          >
                            {isEquippedHere ? (
                              <>
                                <Check className="w-3 h-3" /> Lepas
                              </>
                            ) : owned ? (
                              isGlobalSlot ? (
                                'Aktifkan'
                              ) : (
                                `Apply ke ${shopTargetChar.toUpperCase()}`
                              )
                            ) : (
                              `Beli (${item.price})`
                            )}
                          </button>
                        ) : (
                          <span className="text-[10px] font-black uppercase tracking-wider text-[#FF5E7E]">
                            SOON
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="bg-[#09090B] border-2 border-[#FDE047] px-3.5 py-2 text-[11px] font-semibold text-white/85 flex items-center gap-2">
                <Crown className="w-4 h-4 text-[#FDE047] shrink-0" />
                Gitar, pola, &amp; headphone hanya terpasang ke karakter terpilih ({shopTargetChar.toUpperCase()}), sedangkan Efek Tap, Cahaya Konser, &amp; Skin Panggung aktif di seluruh stage.
              </div>

              <button
                type="button"
                onClick={() => {
                  sfxEngine.playUiClick();
                  setShowShopModal(false);
                }}
                className="-skew-x-6 w-full py-2.5 border-[3px] border-[#09090B] bg-[#22D3EE] hover:bg-[#38BDF8] text-[#09090B] font-display font-black text-sm shadow-[4px_4px_0px_#09090B] cursor-pointer"
              >
                <span className="skew-x-6 block">TUTUP TOKO</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
