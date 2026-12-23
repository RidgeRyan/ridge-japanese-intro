import { escapeHtml } from './dom';

/** Turn {kanji|reading} and *word* markup into ruby text. */
export function sentenceHtml(marked: string): string {
  return escapeHtml(marked)
    .replace(/\{(.*?)\|(.*?)\}/g, '<ruby>$1<rt>$2</rt></ruby>')
    .replace(/\*(.*?)\*/g, '<mark>$1</mark>');
}

/** The sentence without any markup, for the device's own voice. */
export function plainSentence(marked: string): string {
  return marked.replace(/\{(.*?)\|.*?\}/g, '$1').replace(/\*/g, '');
}
