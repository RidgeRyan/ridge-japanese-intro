/** A pad point in 0..1 coordinates, with optional pen pressure: [x, y] or [x, y, pressure]. */
export type Point = number[];
export type Stroke = Point[];

export type KanaSet = 'basic' | 'dak' | 'combo';
export type Script = 'h' | 'k';

export interface Kana {
  /** hiragana form */
  h: string;
  /** romaji */
  r: string;
  set: KanaSet;
  /** how it sounds, when that differs from the romaji (を → o) */
  snd: string;
}

export type QuestionType = 'draw' | 'listen' | 'read';
export type Mode = 'mix' | QuestionType;

export interface Cfg {
  mode: Mode;
  script: Script | 'b';
  sets: KanaSet[];
  len: number;
  dp: 'snd' | 'rom';
  weak: boolean;
  auto: boolean;
  instant: boolean;
}

export interface AutoResult {
  ok: boolean;
  looks: string | null;
  notes: string[];
}

export interface Item {
  /** the kana as shown, in its script */
  k: string;
  h: string;
  r: string;
  snd: string;
  sc: Script;
  set: KanaSet;
  type: QuestionType;
  /** strokes for draw, the chosen kana for listen, typed text for read */
  ans: Stroke[] | string | null;
  /** manual override on the results page */
  mark: boolean | null;
  choices?: string[];
  auto?: AutoResult | null;
  revealed?: boolean;
  tries?: number;
  first?: { ans: Item['ans']; auto?: AutoResult | null };
  retry?: { n: number; ok: boolean };
}

export interface Quiz {
  items: Item[];
  i: number;
  mode: Mode;
}

export interface Results {
  items: Item[];
  id: number;
  mode: Mode;
}

export type View = 'setup' | 'quiz' | 'res' | 'prac' | 'log';

export interface Practice {
  sc: Script;
  /** index into ALL */
  i: number;
  /** guide mode: 0 none, 1 kana, 2 stroke order, 3 animated */
  gm: number;
  pg?: number;
}

export interface State {
  view: View;
  cfg: Cfg | null;
  quiz: Quiz | null;
  res: Results | null;
  prac: Practice;
}

export interface Session {
  id: number;
  t: number;
  mode: Mode;
  n: number;
  ok: number;
  pending: number;
  miss: string[];
}

declare global {
  interface Window {
    /** optional VOICEVOX clips from audio.js (see tools/make_audio.py) */
    KANA_AUDIO?: Record<string, string>;
  }
}
