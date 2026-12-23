import type { QuizSettings, Results, Session } from './types';

/** localStorage keys */
export const KEYS = {
  settings: 'kanaCheck.settings',
  sessions: 'kanaCheck.sessions',
  resultIds: 'kanaCheck.resultIds',
  resultPrefix: 'kanaCheck.results.',
  voice: 'kanaCheck.voice',
  volume: 'kanaCheck.volume',
  quizAutoPlay: 'kanaCheck.quizAutoPlay',
  practiceAutoPlay: 'kanaCheck.practiceAutoPlay',
  brush: 'kanaCheck.brush',
  grid: 'kanaCheck.grid',
  hideChart: 'kanaCheck.hideChart',
  romaji: 'kanaCheck.romaji',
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
  set(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full or unavailable */
    }
  },
};

/** Score summaries for "Recent quizzes" and the missed-kana weighting. */
let sessions: Session[] = store.get<Session[]>(KEYS.sessions, []);

export function getSessions(): Session[] {
  return sessions;
}

export function saveSession(session: Session): void {
  const existing = sessions.findIndex((saved) => saved.id === session.id);
  if (existing < 0) sessions.push(session);
  else sessions[existing] = session;
  sessions = sessions.slice(-30);
  store.set(KEYS.sessions, sessions);
}

/** How often each kana was missed in the last 20 quizzes. */
export function missCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const session of sessions.slice(-20)) {
    for (const kana of session.missed || []) counts[kana] = (counts[kana] || 0) + 1;
  }
  return counts;
}

/** Ids of the full results kept for reopening (the last 10). */
export function savedResultIds(): number[] {
  return store.get<number[]>(KEYS.resultIds, []);
}

export interface SavedResults {
  mode: Results['mode'];
  settings: QuizSettings | null;
  questions: Results['questions'];
}

export function saveResults(results: Results, settings: QuizSettings | null): void {
  // round stroke points to keep the saved copy small
  const questions = results.questions.map((question) => ({
    ...question,
    answer:
      question.type === 'draw' && Array.isArray(question.answer)
        ? question.answer.map((stroke) => stroke.map((point) => point.map((value) => +value.toFixed(3))))
        : question.answer,
  }));
  const ids = savedResultIds().filter((id) => id !== results.id);
  ids.push(results.id);
  const dropOldest = () => {
    const oldest = ids.shift();
    try {
      localStorage.removeItem(KEYS.resultPrefix + oldest);
    } catch {
      /* ignore */
    }
  };
  while (ids.length > 10) dropOldest();
  // if storage is full, drop older results until this one fits
  for (;;) {
    try {
      const saved: SavedResults = { mode: results.mode, settings, questions };
      localStorage.setItem(KEYS.resultPrefix + results.id, JSON.stringify(saved));
      break;
    } catch {
      if (ids.length <= 1) return;
      dropOldest();
    }
  }
  store.set(KEYS.resultIds, ids);
}

export function loadResults(id: number): SavedResults | null {
  return store.get<SavedResults | null>(KEYS.resultPrefix + id, null);
}
