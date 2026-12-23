/**
 * Decides what to learn today and what to quiz. Pure functions over the saved entries, no page code.
 *
 * - Three new kanji a day. Missed days don't pile up.
 * - Every quiz covers the nine kanji learned most recently.
 * - A kanji counts as known well after three quiz days in a row without a miss. Kanji that leave the
 *   last nine before that keep coming back, a few per quiz, until they get there.
 */
import type { KanjiInfo } from './types';
import type { LearningOrder } from './store';

export const KANJI_PER_DAY = 3;
export const RECENT_COUNT = 9;
export const STREAK_TO_KNOW = 3;
export const MAX_RETURNING = 6;

/** Everything saved about one kanji. */
export interface Entry {
  /** when it was learned (ms), 0 if it isn't learned */
  learnedAt: number;
  learnedDay: number;
  /** marked "I already know this", so it is never taught or quizzed */
  alreadyKnown: boolean;
  /** quiz days in a row without a miss */
  streak: number;
  /** the streak before today's quiz, so today's result can be changed */
  streakBefore: number;
  lastQuizDay: number;
  /** last change (ms); the newer copy wins when two devices are merged */
  updatedAt: number;
}

export type Entries = Map<string, Entry>;

export function emptyEntry(): Entry {
  return {
    learnedAt: 0,
    learnedDay: 0,
    alreadyKnown: false,
    streak: 0,
    streakBefore: 0,
    lastQuizDay: 0,
    updatedAt: 0,
  };
}

/** Local calendar day as a number that goes up by one each day. */
export function dayNumber(date: Date = new Date()): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
}

export type Status = 'new' | 'learning' | 'known';

export function statusOf(entry: Entry | undefined): Status {
  if (!entry || (!entry.learnedAt && !entry.alreadyKnown)) return 'new';
  return entry.alreadyKnown || entry.streak >= STREAK_TO_KNOW ? 'known' : 'learning';
}

/** Kanji learned through lessons, newest first. */
function learnedNewestFirst(entries: Entries): string[] {
  return [...entries]
    .filter(([, entry]) => entry.learnedAt && !entry.alreadyKnown)
    .sort(([, first], [, second]) => second.learnedAt - first.learnedAt)
    .map(([kanji]) => kanji);
}

export function lastNine(entries: Entries): string[] {
  return learnedNewestFirst(entries).slice(0, RECENT_COUNT);
}

/** Older kanji that aren't known well yet, the longest unquizzed first. */
export function returning(entries: Entries): string[] {
  return learnedNewestFirst(entries)
    .slice(RECENT_COUNT)
    .filter((kanji) => statusOf(entries.get(kanji)) === 'learning')
    .sort((first, second) => {
      const [firstEntry, secondEntry] = [entries.get(first)!, entries.get(second)!];
      return firstEntry.lastQuizDay - secondEntry.lastQuizDay || firstEntry.learnedAt - secondEntry.learnedAt;
    });
}

export function learnedOn(entries: Entries, day: number): string[] {
  return learnedNewestFirst(entries)
    .filter((kanji) => entries.get(kanji)!.learnedDay === day)
    .reverse();
}

/** Today's kanji: the ones already learned today, then the next new ones. */
export function todaysKanji(entries: Entries, kanjiList: KanjiInfo[], order: LearningOrder, day: number): string[] {
  const done = learnedOn(entries, day);
  if (done.length >= KANJI_PER_DAY) return done;
  let candidates = kanjiList.filter((info) => statusOf(entries.get(info.kanji)) === 'new');
  if (order === 'frequency') {
    candidates = candidates.sort((first, second) => first.frequency - second.frequency);
  }
  return done.concat(candidates.slice(0, KANJI_PER_DAY - done.length).map((info) => info.kanji));
}

/** Update an entry with a quiz result. Only the first quiz of the day counts; `amend` changes that result. */
export function recordResult(entry: Entry, right: boolean, day: number, amend: boolean, now: number): Entry {
  const quizzedToday = entry.lastQuizDay === day;
  if (quizzedToday && !amend) return entry;
  const streakBefore = quizzedToday ? entry.streakBefore : entry.streak;
  return { ...entry, streakBefore, streak: right ? streakBefore + 1 : 0, lastQuizDay: day, updatedAt: now };
}
