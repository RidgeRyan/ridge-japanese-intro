/** Finds kanji by the kanji itself, an English meaning, or a reading in kana or romaji. */
import { readingMatches } from './reading';
import type { KanjiInfo } from './types';

/**
 * Many short words are both English and romaji, such as "to" and "sake", so both are looked up. Kanji with that exact
 * reading or meaning come before ones whose meaning only has a word that starts with the text.
 */
export function searchKanji(kanjiList: KanjiInfo[], text: string): KanjiInfo[] {
  const lower = text.toLowerCase();
  const exact: KanjiInfo[] = [];
  const partial: KanjiInfo[] = [];
  for (const info of kanjiList) {
    const meanings = [info.meaning, ...info.also].map((meaning) => meaning.toLowerCase());
    const isExact =
      [...text].includes(info.kanji) ||
      meanings.some((meaning) => meaning.split(/, */).includes(lower)) ||
      readingMatches(
        text,
        [...info.on, ...info.kun].map((reading) => reading.replace(/[.-]/g, '')),
      );
    if (isExact) exact.push(info);
    else if (meanings.some((meaning) => ` ${meaning}`.includes(` ${lower}`))) partial.push(info);
  }
  return [...exact, ...partial];
}
