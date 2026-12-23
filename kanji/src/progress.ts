/** Learning progress and quiz scores, saved in this browser. */
import { KEYS, store } from './store';
import { dayNumber, emptyEntry, recordResult, type Entries, type Entry } from './schedule';
import type { Session } from './types';

/** Compact saved form of an entry, since there can be 2,136 of them. */
type PackedEntry = [number, number, number, number, number, number, number];

interface SavedProgress {
  entries: Record<string, PackedEntry>;
  sessions: Session[];
}

export const entries: Entries = new Map();
let sessions: Session[] = [];
const MAX_SESSIONS = 60;

function pack(entry: Entry): PackedEntry {
  return [
    entry.learnedAt,
    entry.learnedDay,
    entry.alreadyKnown ? 1 : 0,
    entry.streak,
    entry.streakBefore,
    entry.lastQuizDay,
    entry.updatedAt,
  ];
}

function unpack(packed: PackedEntry): Entry {
  const [learnedAt, learnedDay, alreadyKnown, streak, streakBefore, lastQuizDay, updatedAt] = packed;
  return { learnedAt, learnedDay, alreadyKnown: !!alreadyKnown, streak, streakBefore, lastQuizDay, updatedAt };
}

function serialize(): string {
  const saved: SavedProgress = { entries: {}, sessions };
  for (const kanji of [...entries.keys()].sort()) saved.entries[kanji] = pack(entries.get(kanji)!);
  return JSON.stringify(saved);
}

function mergeIn(saved: SavedProgress): void {
  for (const [kanji, packed] of Object.entries(saved.entries ?? {})) {
    const incoming = unpack(packed);
    const current = entries.get(kanji);
    if (!current || incoming.updatedAt > current.updatedAt) entries.set(kanji, incoming);
  }
  const byId = new Map<number, Session>();
  for (const session of [...(saved.sessions ?? []), ...sessions]) byId.set(session.id, session);
  sessions = [...byId.values()].sort((first, second) => first.id - second.id).slice(-MAX_SESSIONS);
}

/** Read the saved progress. Another tab may have added to it, so the newer entry wins for each kanji. */
export function loadProgress(): void {
  mergeIn(store.get<SavedProgress>(KEYS.progress, { entries: {}, sessions: [] }));
}

function save(): void {
  loadProgress();
  store.set(KEYS.progress, JSON.parse(serialize()));
}

export function getSessions(): Session[] {
  return sessions;
}

export function entryOf(kanji: string): Entry {
  return entries.get(kanji) ?? emptyEntry();
}

export function markLearned(kanji: string): void {
  if (entries.get(kanji)?.learnedAt) return;
  const now = Date.now();
  entries.set(kanji, { ...emptyEntry(), learnedAt: now, learnedDay: dayNumber(), updatedAt: now });
  save();
}

export function setAlreadyKnown(kanji: string, alreadyKnown: boolean): void {
  entries.set(kanji, { ...entryOf(kanji), alreadyKnown, updatedAt: Date.now() });
  save();
}

/** Save a quiz's score and, unless it was a grade quiz, what it says about each kanji. */
export function recordQuiz(session: Session, results: Map<string, boolean>, day: number, amend: boolean): void {
  const now = Date.now();
  for (const [kanji, right] of session.grade ? [] : results) {
    const entry = entries.get(kanji);
    if (entry) entries.set(kanji, recordResult(entry, right, day, amend, now));
  }
  const existing = sessions.findIndex((saved) => saved.id === session.id);
  if (existing < 0) sessions.push(session);
  else sessions[existing] = session;
  sessions = sessions.slice(-MAX_SESSIONS);
  save();
}
