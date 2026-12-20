import type { Cfg, Results, Session } from './types';

/** localStorage with JSON and silent failure (private mode, full storage). */
export const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(key);
      return v ? (JSON.parse(v) as T) : fallback;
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
let sessions: Session[] = store.get<Session[]>('kq.sessions', []);

export const getSessions = (): Session[] => sessions;

export function putSession(s: Session): void {
  const i = sessions.findIndex((x) => x.id === s.id);
  if (i < 0) sessions.push(s);
  else sessions[i] = s;
  sessions = sessions.slice(-30);
  store.set('kq.sessions', sessions);
}

/** How often each kana was missed in the last 20 quizzes. */
export function missCounts(): Record<string, number> {
  const m: Record<string, number> = {};
  for (const s of sessions.slice(-20)) for (const k of s.miss || []) m[k] = (m[k] || 0) + 1;
  return m;
}

/** Ids of the full results kept for reopening (the last 10). */
export const resultIds = (): number[] => store.get<number[]>('kq.rids', []);

export interface SavedResults {
  mode: Results['mode'];
  cfg: Cfg | null;
  items: Results['items'];
}

export function saveResults(r: Results, cfg: Cfg | null): void {
  // round stroke points to keep the saved copy small
  const items = r.items.map((it) => ({
    ...it,
    ans:
      it.type === 'draw' && Array.isArray(it.ans)
        ? it.ans.map((stroke) => stroke.map((pt) => pt.map((v) => +v.toFixed(3))))
        : it.ans,
  }));
  const ids = resultIds().filter((x) => x !== r.id);
  ids.push(r.id);
  const dropOldest = () => {
    const old = ids.shift();
    try {
      localStorage.removeItem('kq.r.' + old);
    } catch {
      /* ignore */
    }
  };
  while (ids.length > 10) dropOldest();
  // if storage is full, drop older results until this one fits
  for (;;) {
    try {
      localStorage.setItem('kq.r.' + r.id, JSON.stringify({ mode: r.mode, cfg, items }));
      break;
    } catch {
      if (ids.length <= 1) return;
      dropOldest();
    }
  }
  store.set('kq.rids', ids);
}

export const loadResults = (id: number): SavedResults | null => store.get<SavedResults | null>('kq.r.' + id, null);
