import { escapeHtml } from './dom';
import type { Sentence } from './types';

/** A piece of a sentence that can't be cut: one letter, or kanji that share their furigana. */
interface Piece {
  written: string;
  sound: string;
  /** part of the word being practised */
  marked: boolean;
}

/** Read the {kanji|reading} and *word* markup. */
function piecesOf(marked: string): Piece[] {
  const pieces: Piece[] = [];
  let insideMark = false;
  for (const [text, written, sound] of marked.matchAll(/\{(.*?)\|(.*?)\}|[^]/gu)) {
    if (text === '*') insideMark = !insideMark;
    else pieces.push({ written: written ?? text, sound: sound ?? '', marked: insideMark });
  }
  return pieces;
}

function piecesHtml(pieces: Piece[]): string {
  let html = '';
  let insideMark = false;
  for (const { written, sound, marked } of pieces) {
    if (marked !== insideMark) html += marked ? '<mark>' : '</mark>';
    insideMark = marked;
    html += sound ? `<ruby>${escapeHtml(written)}<rt>${escapeHtml(sound)}</rt></ruby>` : escapeHtml(written);
  }
  return insideMark ? `${html}</mark>` : html;
}

/** A sentence with furigana, where each word can be tapped for its definition. */
export function sentenceHtml(sentence: Sentence): string {
  const pieces = piecesOf(sentence.text);
  const parts = sentence.parts ?? [];
  let html = '';
  let position = 0;
  /** take the pieces up to a position in the plain text */
  const takeUntil = (end: number): Piece[] => {
    const taken: Piece[] = [];
    while (pieces.length && position < end) {
      const piece = pieces.shift()!;
      taken.push(piece);
      position += piece.written.length;
    }
    return taken;
  };
  for (let index = 0; index < parts.length; index += 4) {
    const [start, length, entry, meaning] = parts.slice(index, index + 4);
    html += piecesHtml(takeUntil(start));
    const word = takeUntil(start + length);
    const written = escapeHtml(word.map((piece) => piece.written).join(''));
    html += `<span class="word" role="button" tabindex="0" data-entry="${entry}" data-meaning="${meaning}" data-written="${written}">${piecesHtml(word)}</span>`;
  }
  return html + piecesHtml(takeUntil(Infinity));
}

/** The sentence without any markup, for the device's own voice. */
export function plainSentence(marked: string): string {
  return marked.replace(/\{(.*?)\|.*?\}/g, '$1').replace(/\*/g, '');
}
