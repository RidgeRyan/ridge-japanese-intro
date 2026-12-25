import type { QuestionKind } from './types';

/** localStorage keys */
export const KEYS = {
  settings: 'kanjiCheck.settings',
  progress: 'kanjiCheck.progress',
  liveQuiz: 'kanjiCheck.liveQuiz',
  results: 'kanjiCheck.results',
  voice: 'kanjiCheck.voice',
  volume: 'kanjiCheck.volume',
  brush: 'kanjiCheck.brush',
} as const;

/** localStorage with JSON and silent failure (private mode, full storage). */
export const store = {
  get<Value>(key: string, fallback: Value): Value {
    try {
      const saved = localStorage.getItem(key);
      return saved ? (JSON.parse(saved) as Value) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown): boolean {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  remove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      /* storage unavailable */
    }
  },
};

export type LearningOrder = 'grade' | 'frequency';
export type GuideMode = 'none' | 'kanji' | 'order' | 'animated';

export interface Settings {
  order: LearningOrder;
  /** new kanji in each day's lesson, 0 to only review */
  newKanjiPerDay: number;
  /** kanji learned on earlier days that the daily quiz adds to today's new ones */
  earlierPerQuiz: number;
  kinds: QuestionKind[];
  showAnswers: boolean;
  quizAutoPlay: boolean;
  studyAutoPlay: boolean;
  grid: boolean;
  furigana: boolean;
  english: boolean;
  guide: GuideMode;
  /** how many kanji a grade quiz picks, 0 for the whole grade */
  gradeQuizSize: number;
}

export const settings: Settings = {
  order: 'grade',
  newKanjiPerDay: 5,
  earlierPerQuiz: 15,
  kinds: ['draw', 'meaning', 'reading'],
  showAnswers: false,
  quizAutoPlay: true,
  studyAutoPlay: false,
  grid: true,
  furigana: true,
  english: true,
  guide: 'animated',
  gradeQuizSize: 10,
  ...store.get<Partial<Settings>>(KEYS.settings, {}),
};

export function changeSettings(changes: Partial<Settings>): void {
  Object.assign(settings, changes);
  store.set(KEYS.settings, settings);
}
