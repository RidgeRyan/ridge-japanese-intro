/** A card with a word's dictionary entry, opened by tapping the word in a sentence. */
import { dictionaryEntry, isKnownCharacter, kanjiInfo, loadDictionary, type DictionaryEntry } from '../data';
import { escapeHtml, query } from '../dom';

/** space kept between the card, the word and the edges of the window */
const GAP = 8;
/** below this height the card opens on the roomier side of the word */
const COMFORTABLE_HEIGHT = 300;

const card = query('#definition');
const content = query('#definitionContent');
let openWord: HTMLElement | null = null;
let isAbove = false;
let kanjiOnPage = '';

function kanjiHtml(entry: DictionaryEntry): string {
  const characters = [...new Set(entry.word + entry.withKanji)].filter((character) =>
    /\p{Script=Han}/u.test(character),
  );
  const tiles = characters
    .filter((character) => character !== '々')
    .map((character) => {
      const written = `<span class="jp" lang="ja">${character}</span>`;
      if (!isKnownCharacter(character)) return `<span class="tile">${written}<small>not jōyō</small></span>`;
      const meaning = `<small>${escapeHtml(kanjiInfo(character).meaning)}</small>`;
      return character === kanjiOnPage
        ? `<span class="tile" aria-current="page">${written}${meaning}</span>`
        : `<button type="button" class="tile" data-kanji="${character}">${written}${meaning}</button>`;
    });
  return tiles.length ? `<div class="wordKanji">${tiles.join('')}</div>` : '';
}

/** How the sentence writes the word, when that isn't the dictionary form, and what it means there. */
function hereHtml(entry: DictionaryEntry, asWritten: string, meaning: string): string {
  const parts = [
    asWritten === entry.word ? '' : `<span class="jp" lang="ja">${escapeHtml(asWritten)}</span>`,
    meaning ? `<b>${escapeHtml(meaning)}</b>` : '',
  ].filter(Boolean);
  return parts.length ? `<p class="here">Here: ${parts.join(', ')}</p>` : '';
}

function entryHtml(entry: DictionaryEntry, asWritten: string, meaning: string): string {
  const word = escapeHtml(entry.word);
  const headword = entry.reading ? `<ruby>${word}<rt>${escapeHtml(entry.reading)}</rt></ruby>` : word;
  const otherForm = entry.withKanji
    ? `<p class="note">Also written <span class="jp" lang="ja">${escapeHtml(entry.withKanji)}</span></p>`
    : '';
  let lastKind = '';
  const senses = entry.senses.map(({ kind, meanings, note }) => {
    const kindHtml = kind && kind !== lastKind ? `<span class="kind">${escapeHtml(kind)}</span>` : '';
    lastKind = kind;
    return `<li>${kindHtml}${escapeHtml(meanings.join('; '))}${note ? `<span class="remark">${escapeHtml(note)}</span>` : ''}</li>`;
  });
  return (
    `<p class="headword jp" lang="ja">${headword}</p>` +
    hereHtml(entry, asWritten, meaning) +
    otherForm +
    `<ol${senses.length === 1 ? ' class="single"' : ''}>${senses.join('')}</ol>${kanjiHtml(entry)}`
  );
}

/** Put the card right under or over the word, inside the space between the header and the footer. */
function placeCard(chooseSide: boolean): void {
  if (!openWord) return;
  const word = openWord.getClientRects()[0];
  const top = query('header').getBoundingClientRect().bottom;
  const pageBar = query('#pageBar');
  const bottom = (pageBar.hidden ? query('footer') : pageBar).getBoundingClientRect().top;
  if (!word || word.bottom < top || word.top > bottom) {
    closeDefinition();
    return;
  }
  // the furigana sticks out above the word's own box
  const wordTop = Math.min(word.top, openWord.querySelector('rt')?.getClientRects()[0]?.top ?? word.top);
  const roomAbove = wordTop - Math.max(top, 0) - 2 * GAP;
  const roomBelow = bottom - word.bottom - 2 * GAP;
  if (chooseSide) {
    isAbove = roomBelow < Math.min(COMFORTABLE_HEIGHT, card.scrollHeight) && roomAbove > roomBelow;
    card.style.maxHeight = `${Math.max(120, isAbove ? roomAbove : roomBelow)}px`;
  }
  const farthestLeft = document.documentElement.clientWidth - card.offsetWidth - GAP;
  card.style.left = `${Math.max(GAP, Math.min(word.left - GAP, farthestLeft))}px`;
  card.style.top = `${isAbove ? wordTop - card.offsetHeight - GAP : word.bottom + GAP}px`;
}

export function closeDefinition(): void {
  if (card.matches(':popover-open')) card.hidePopover();
}

async function openDefinition(word: HTMLElement): Promise<void> {
  openWord = word;
  content.innerHTML = '<p class="note">Loading the dictionary…</p>';
  card.style.maxHeight = '';
  if (!card.matches(':popover-open')) card.showPopover();
  word.classList.add('open');
  placeCard(true);
  try {
    await loadDictionary();
  } catch {
    if (openWord === word) {
      content.innerHTML =
        '<p class="note">The dictionary could not be loaded. Check your connection and tap the word again.</p>';
      placeCard(true);
    }
    return;
  }
  // another word was tapped, or the card was closed, while the dictionary loaded
  if (openWord !== word) return;
  card.style.maxHeight = '';
  const entry = dictionaryEntry(Number(word.dataset.entry));
  content.innerHTML = entryHtml(
    entry,
    word.dataset.written ?? '',
    entry.meaningsHere[Number(word.dataset.meaning)] ?? '',
  );
  card.scrollTop = 0;
  placeCard(true);
  card.focus({ preventScroll: true });
}

/** Make the words inside an element open their definition. */
export function connectDefinitions(
  root: HTMLElement,
  currentKanji: () => string,
  openKanji: (kanji: string) => void,
): void {
  // the tap that closes the card by landing outside it may be on the word that opened it
  let wordAtPress: HTMLElement | null = null;
  root.addEventListener('pointerdown', () => (wordAtPress = openWord), { capture: true });
  const openFrom = (event: Event): void => {
    const word = (event.target as Element).closest<HTMLElement>('.word');
    if (!word) return;
    event.preventDefault();
    const wasOpen = wordAtPress === word;
    wordAtPress = null;
    if (wasOpen) return;
    kanjiOnPage = currentKanji();
    void openDefinition(word);
  };
  root.addEventListener('click', openFrom);
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') openFrom(event);
  });
  card.addEventListener('beforetoggle', (event) => {
    if ((event as ToggleEvent).newState !== 'closed') return;
    openWord?.classList.remove('open');
    openWord = null;
  });
  card.addEventListener('click', (event) => {
    const kanji = (event.target as Element).closest<HTMLElement>('[data-kanji]')?.dataset.kanji;
    if (!kanji) return;
    closeDefinition();
    openKanji(kanji);
  });
  query('#definitionClose').addEventListener('click', closeDefinition);
  // follow the word when the page or the details column scrolls
  addEventListener(
    'scroll',
    (event) => {
      if (event.target !== card) placeCard(false);
    },
    { capture: true, passive: true },
  );
  addEventListener('resize', () => placeCard(true));
  document.addEventListener('pageturn', closeDefinition);
}
