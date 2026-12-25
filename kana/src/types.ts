/** A pad point in 0..1 coordinates, with optional pen pressure: [x, y] or [x, y, pressure]. */
export type Point = number[];
export type Stroke = Point[];

export type KanaSet = 'basic' | 'dakuten' | 'combo';
/** 'hiragana' or 'katakana' */
export type Script = 'hiragana' | 'katakana';

export interface Kana {
  hiragana: string;
  romaji: string;
  set: KanaSet;
  /** how it sounds, when that differs from the romaji (を is said "o") */
  sound: string;
}

export type QuestionType = 'draw' | 'listen' | 'read';
export type Mode = 'mix' | QuestionType;

export interface QuizSettings {
  mode: Mode;
  script: Script | 'both';
  sets: KanaSet[];
  /** number of questions, or 0 for every kana once */
  length: number;
  /** what a drawing question shows: just the sound, or the sound and the romaji */
  drawingPrompt: 'sound' | 'romaji';
  favorMissed: boolean;
  autoCheck: boolean;
  showAnswers: boolean;
}

export interface CheckResult {
  passed: boolean;
  /** the kana the drawing looked more like, when it didn't pass */
  looksLike: string | null;
  notes: string[];
}

export interface Question {
  /** the kana as shown, in its script */
  kana: string;
  hiragana: string;
  romaji: string;
  sound: string;
  script: Script;
  set: KanaSet;
  type: QuestionType;
  /** strokes for draw, the chosen kana for listen, the typed text for read */
  answer: Stroke[] | string | null;
  /** manual Right/Wrong on the results page, overruling the automatic check */
  mark: boolean | null;
  choices?: string[];
  check?: CheckResult | null;
  revealed?: boolean;
  /** the romaji was asked for, on a draw question that only plays the sound */
  romajiShown?: boolean;
  attempts?: number;
  firstTry?: { answer: Question['answer']; check?: CheckResult | null };
  retry?: { attempts: number; passed: boolean };
}

export interface Quiz {
  questions: Question[];
  index: number;
  mode: Mode;
}

export interface Results {
  questions: Question[];
  id: number;
  mode: Mode;
}

export type View = 'setup' | 'quiz' | 'results' | 'practice' | 'updates';

export interface Practice {
  script: Script;
  /** index into ALL_KANA */
  index: number;
  /** 0 no guide, 1 kana guide, 2 stroke order, 3 animated stroke order */
  guideMode: number;
}

export interface State {
  view: View;
  settings: QuizSettings | null;
  quiz: Quiz | null;
  results: Results | null;
  practice: Practice;
}

export interface Session {
  id: number;
  time: number;
  mode: Mode;
  total: number;
  correct: number;
  unmarked: number;
  missed: string[];
}

declare global {
  interface Window {
    /** optional VOICEVOX clips from audio.js (see tools/make_audio.py) */
    KANA_AUDIO?: Record<string, string>;
  }
}
