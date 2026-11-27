export type CharacterId = 'dudu' | 'bubu' | 'riko' | 'trio';
export type SingleCharacterId = 'dudu' | 'bubu' | 'riko';

export type Difficulty = 'santai' | 'normal' | 'pro';

export type Lane = 0 | 1 | 2;

export type JudgementType = 'perfect' | 'bagus' | 'good' | 'miss';

export type GameScreen = 'menu' | 'characters' | 'songs' | 'profile' | 'playing' | 'results';

export type PatternStyle = 'stars' | 'polka';
export type ParticleStyle = 'default' | 'hearts' | 'lightning' | 'rainbow';
export type StageThemeId = 'default' | 'sunset' | 'neoncity';

export type ShopSlot = 'guitar' | 'pattern' | 'headphone' | 'stage' | 'particle' | 'stageTheme';

export interface ShopItem {
  id: string;
  name: string;
  category: string;
  slot: ShopSlot;
  description: string;
  price: number;
  accent: string;
  guitarHex?: number;
  headphoneHex?: number;
  patternStyle?: PatternStyle;
  particleStyle?: ParticleStyle;
  stageTheme?: StageThemeId;
  available: boolean;
}

export interface CharacterLoadout {
  guitarId: string | null;
  headphoneId: string | null;
  patternId: string | null;
}

export const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'guitar-neon-free',
    name: 'Gitar Listrik Neon Star',
    category: 'Gitar 3D · 1 Karakter',
    slot: 'guitar',
    description: 'Pasang gitar listrik neon cyan ke 1 karakter pilihanmu.',
    price: 0,
    accent: '#22D3EE',
    guitarHex: 0x22d3ee,
    available: true,
  },
  {
    id: 'pattern-stars-20',
    name: 'Pola Bintang Konser',
    category: 'Pola / Pattern · 1 Karakter',
    slot: 'pattern',
    description: 'Pola bintang emas & garis ceria di badan karakter pilihan.',
    price: 20,
    accent: '#FDE047',
    patternStyle: 'stars',
    available: true,
  },
  {
    id: 'pattern-polka-20',
    name: 'Pola Polka Neon Pop',
    category: 'Pola / Pattern · 1 Karakter',
    slot: 'pattern',
    description: 'Pola titik warna-warni pop ceria pada 1 karakter pilihan.',
    price: 20,
    accent: '#FF5E7E',
    patternStyle: 'polka',
    available: true,
  },
  {
    id: 'headphone-dj-50',
    name: 'Headphone DJ Emas',
    category: 'Headphone 3D · 1 Karakter',
    slot: 'headphone',
    description: 'Headphone DJ emas berkilau untuk 1 karakter pilihanmu.',
    price: 50,
    accent: '#FBBF24',
    headphoneHex: 0xfbbf24,
    available: true,
  },
  {
    id: 'stage-light-30',
    name: 'Cahaya Konser Panggung',
    category: 'Efek Panggung 3D',
    slot: 'stage',
    description: 'Sorotan lampu konser neon yang menyala di seluruh panggung!',
    price: 30,
    accent: '#A855F7',
    available: true,
  },
  {
    id: 'fx-hearts-25',
    name: 'Efek Partikel Hati Pastel',
    category: 'Efek Tap Panah',
    slot: 'particle',
    description: 'Ledakan partikel hati pastel romantis saat menekan panah.',
    price: 25,
    accent: '#FB7185',
    particleStyle: 'hearts',
    available: true,
  },
  {
    id: 'fx-lightning-40',
    name: 'Efek Petir Neon Cyber',
    category: 'Efek Tap Panah',
    slot: 'particle',
    description: 'Kilatan petir neon biru-ungu setiap hit Perfect & Bagus.',
    price: 40,
    accent: '#38BDF8',
    particleStyle: 'lightning',
    available: true,
  },
  {
    id: 'fx-rainbow-60',
    name: 'Efek Kembang Api Pelangi',
    category: 'Efek Tap Panah',
    slot: 'particle',
    description: 'Pesta kembang api pelangi meriah di layar & panggung 3D!',
    price: 60,
    accent: '#F472B6',
    particleStyle: 'rainbow',
    available: true,
  },
  {
    id: 'theme-sunset-45',
    name: 'Skin Panggung Pantai Senja',
    category: 'Skin Panggung 3D',
    slot: 'stageTheme',
    description: 'Panggung senja hangat dengan langit oranye-ungu & lantai emas.',
    price: 45,
    accent: '#FB923C',
    stageTheme: 'sunset',
    available: true,
  },
  {
    id: 'theme-neoncity-75',
    name: 'Skin Panggung Kota Neon',
    category: 'Skin Panggung 3D',
    slot: 'stageTheme',
    description: 'Panggung malam futuristik dengan gedung neon & lantai grid cyan.',
    price: 75,
    accent: '#22D3EE',
    stageTheme: 'neoncity',
    available: true,
  },
];

export interface SongRecord {
  bestScore: number;
  bestAccuracy: number;
  bestGrade: string;
}

export interface PlayerProfile {
  name: string;
  totalScore: number;
  bestScore: number;
  bestCombo: number;
  songsPlayed: number;
  coins: number;
  ownedItems: string[];
  equippedByChar: Record<SingleCharacterId, CharacterLoadout>;
  equippedStageLightId: string | null;
  equippedParticleId: string | null;
  equippedStageThemeId: string | null;
  records: Record<string, SongRecord>;
}

export interface MusicTrack {
  id: string;
  title: string;
  subtitle: string;
  source: 'folder' | 'builtin' | 'upload';
  url?: string;
  file?: File;
  builtinId?: string;
  ext: string;
  sizeBytes?: number;
  bpmHint?: number;
}

export interface BeatNote {
  id: number;
  time: number;
  holdDuration?: number;
  isDouble?: boolean;
  lane: Lane;
  energy: number;
  hit: boolean;
  missed: boolean;
  holding?: boolean;
  holdCompleted?: boolean;
}

export interface AnalyzedChart {
  bpm: number;
  duration: number;
  chorusStartSec: number;
  notes: BeatNote[];
  waveform: number[];
  audioBuffer: AudioBuffer;
}

export interface JudgementEvent {
  id: number;
  type: JudgementType;
  lane: Lane;
  points: number;
  timestamp: number;
  isHoldBonus?: boolean;
}

export interface GameStats {
  score: number;
  combo: number;
  maxCombo: number;
  perfect: number;
  bagus: number;
  good: number;
  miss: number;
  health: number;
  bonusCharge: number;
  bonusStars: number;
  bonusRemainingSec: number;
  lastJudgement: JudgementEvent | null;
  danceTimeActive: boolean;
}

export const JUDGEMENT_CONFIG: Record<
  JudgementType,
  {
    label: string;
    points: number;
    windowSec: number;
    color: string;
    strokeColor: string;
  }
> = {
  perfect: {
    label: 'PERFECT!',
    points: 300,
    windowSec: 0.06,
    color: '#FBBF24',
    strokeColor: '#92400E',
  },
  bagus: {
    label: 'BAGUS!',
    points: 200,
    windowSec: 0.11,
    color: '#38BDF8',
    strokeColor: '#075985',
  },
  good: {
    label: 'GOOD!',
    points: 100,
    windowSec: 0.165,
    color: '#FB7185',
    strokeColor: '#9F1239',
  },
  miss: {
    label: 'MISS!',
    points: -50,
    windowSec: 0.21,
    color: '#EF4444',
    strokeColor: '#7F1D1D',
  },
};

export const LANE_CONFIG: Array<{
  lane: Lane;
  symbol: string;
  keyLabel: string;
  altKeyLabel: string;
  color: string;
  glowColor: string;
}> = [
  {
    lane: 0,
    symbol: '←',
    keyLabel: '←',
    altKeyLabel: 'A',
    color: '#FF5E7E',
    glowColor: 'rgba(255, 94, 126, 0.45)',
  },
  {
    lane: 1,
    symbol: '↓',
    keyLabel: '↓',
    altKeyLabel: 'S',
    color: '#22D3EE',
    glowColor: 'rgba(34, 211, 238, 0.45)',
  },
  {
    lane: 2,
    symbol: '→',
    keyLabel: '→',
    altKeyLabel: 'D',
    color: '#FBBF24',
    glowColor: 'rgba(251, 191, 36, 0.45)',
  },
];
