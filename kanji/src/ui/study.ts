/** One kanji in full: a pad with stroke-order guides, readings, a memory trick, words and sentences. */
import { allKanji, gradeName, kanjiInfo, kanjiPosition, loadDictionary } from '../data';
import { escapeHtml, query, queryAll, SPEAKER_ICON } from '../dom';
import { checkDrawing } from '../grader';
import { drawGuide } from '../guide';
import { createPad } from '../pad';
import { entries, entryOf, markLearned, setAlreadyKnown } from '../progress';
import { dayNumber, statusOf, todaysKanji } from '../schedule';
import { plainSentence, sentenceHtml } from '../sentence';
import { layoutPages, pageNumber } from '../pages';
import { prepareAudio, speak } from '../speech';
import { changeSettings, settings, type GuideMode, type Settings } from '../store';
import type { DrawingCheck, Word } from '../types';
import { getView, onShow, show, type View } from '../view';
import { connectDefinitions } from './definition';

const studyPad = createPad(query<HTMLCanvasElement>('#studyPad'));
let currentKanji = '';
let renderedKanji = '';
let isLesson = false;
let cameFrom: View = 'today';
/** which page of that view was open, on a phone */
let cameFromPage = 0;
/** the last kanji skipped with "I already know this", so it can be undone */
let justSkipped: string | null = null;

/** a kanji page that was left through a link in a definition */
interface Visit {
  kanji: string;
  isLesson: boolean;
  scrollTop: number;
  detailsScrollTop: number;
  page: number;
}
let trail: Visit[] = [];

/* ---------- lesson ---------- */

function lessonKanji(): string[] {
  return todaysKanji(entries, allKanji, settings.order, dayNumber(), settings.newKanjiPerDay);
}

/** Open today's lesson at a kanji, or at the first one not learned yet. */
export function studyLesson(kanji?: string | Event): void {
  const lesson = lessonKanji();
  const wanted = typeof kanji === 'string' ? kanji : lesson.find((candidate) => !entryOf(candidate).learnedAt);
  if (!wanted) return;
  justSkipped = null;
  trail = [];
  cameFromPage = 0;
  isLesson = true;
  cameFrom = 'today';
  open(wanted);
}

/** Open any kanji to look at or practise. */
export function studyKanji(kanji: string, from: View = 'browse'): void {
  if (getView() === from) cameFromPage = pageNumber();
  isLesson = false;
  trail = [];
  cameFrom = from;
  open(kanji);
}

/** Open a kanji from a definition, with the way back to this page. */
function followKanji(kanji: string): void {
  const { scrollTop } = document.documentElement;
  trail.push({
    kanji: currentKanji,
    isLesson,
    scrollTop,
    detailsScrollTop: query('#studyDetails').scrollTop,
    page: pageNumber(),
  });
  isLesson = false;
  open(kanji);
}

function goBack(): void {
  const visit = trail.pop();
  if (!visit) {
    show(cameFrom, undefined, cameFromPage);
    return;
  }
  isLesson = visit.isLesson;
  currentKanji = visit.kanji;
  studyPad.clear();
  show('study', cameFrom === 'browse' ? 'browse' : 'today', visit.page);
  query('#studyDetails').scrollTop = visit.detailsScrollTop;
  scrollTo({ top: visit.scrollTop, behavior: 'instant' });
}

function open(kanji: string): void {
  currentKanji = kanji;
  studyPad.clear();
  show('study', cameFrom === 'browse' ? 'browse' : 'today');
  if (settings.studyAutoPlay) sayWord(kanjiInfo(kanji).words[0]);
}

function finishKanji(): void {
  markLearned(currentKanji);
  const following = lessonKanji().find((kanji) => !entryOf(kanji).learnedAt);
  if (following) studyLesson(following);
  else show('today');
}

function skipKanji(): void {
  const skipped = currentKanji;
  setAlreadyKnown(skipped, true);
  const following = lessonKanji().find((kanji) => !entryOf(kanji).learnedAt);
  if (!following) {
    show('today');
    return;
  }
  studyLesson(following);
  justSkipped = skipped;
  renderNavigation();
}

/* ---------- page ---------- */

function sayWord(word: Word): void {
  void speak(currentKanji, { clip: word.clip, text: word.reading });
}

function wordHtml(word: Word, wordIndex: number): string {
  const sentences = (word.sentences ?? []).map(
    (sentence, sentenceIndex) =>
      `<li><button type="button" class="say" data-word="${wordIndex}" data-sentence="${sentenceIndex}" aria-label="Play sentence">${SPEAKER_ICON}</button>` +
      `<div><p class="jp" lang="ja">${sentenceHtml(sentence)}</p><p class="english">${escapeHtml(sentence.english)}</p></div></li>`,
  );
  const uses = word.uses ? `<small>${escapeHtml(word.uses)}</small>` : '';
  return (
    `<article><h3><button type="button" class="say" data-word="${wordIndex}" aria-label="Play word">${SPEAKER_ICON}</button>` +
    `<span class="jp" lang="ja"><ruby>${escapeHtml(word.word)}<rt>${escapeHtml(word.reading)}</rt></ruby></span>` +
    `<span class="gloss">${escapeHtml(word.meaning)}</span>${uses}</h3><ul>${sentences.join('')}</ul></article>`
  );
}

function readingsHtml(label: string, readings: string[]): string {
  if (!readings.length) return '';
  // the part after the dot is written in kana: おお.きい
  const shown = readings.map((reading) => {
    const [stem, ending] = escapeHtml(reading).split('.');
    return `<span class="jp" lang="ja">${stem}${ending ? `<i>${ending}</i>` : ''}</span>`;
  });
  return `<div><dt>${label}</dt><dd>${shown.join('')}</dd></div>`;
}

function renderDetails(): void {
  const info = kanjiInfo(currentKanji);
  query('#studyKanji').textContent = info.kanji;
  query('#studyMeaning').textContent = info.meaning;
  query('#studyAlso').textContent = info.also.join(', ');
  query('#studyFacts').textContent =
    `${gradeName(info.grade)} · ${info.strokeCount} stroke${info.strokeCount === 1 ? '' : 's'} · ` +
    `number ${info.frequency.toLocaleString()} by use`;
  query('#studyReadings').innerHTML = readingsHtml('On', info.on) + readingsHtml('Kun', info.kun);
  query('#studyTrick').textContent = info.trick;
  query('#studyWords').innerHTML = info.words.map(wordHtml).join('');
  query('#studyDetails').scrollTop = 0;
}

function showCheck(check: DrawingCheck | null): void {
  const output = query('#studyCheck');
  output.replaceChildren();
  if (!check) return;
  const notes = check.notes.length ? ` (${check.notes.join(', ')})` : '';
  if (check.passed) output.textContent = `Looks right${notes}.`;
  else if (check.looksLike) output.textContent = `Looks more like ${check.looksLike}${notes}.`;
  else output.textContent = `Not close enough yet${notes}. Try again with the guide.`;
}

function renderGuide(): void {
  drawGuide(currentKanji, settings.guide);
  query<HTMLSelectElement>('#guideMenu').value = settings.guide;
  query<HTMLButtonElement>('#guideReplay').disabled = settings.guide !== 'animated';
}

function renderNavigation(): void {
  const entry = entryOf(currentKanji);
  const lesson = lessonKanji();
  const pageBefore = cameFrom === 'browse' ? 'All kanji' : cameFrom === 'results' ? 'Results' : 'Today';
  query('#studyBack').textContent = `‹ ${trail.length ? trail[trail.length - 1].kanji : pageBefore}`;
  query('#studyStep').textContent = isLesson
    ? `Today’s kanji, ${lesson.indexOf(currentKanji) + 1} of ${lesson.length}`
    : '';
  query('#lessonDone').hidden = !isLesson;
  query('#lessonDone').textContent =
    lesson.filter((kanji) => !entryOf(kanji).learnedAt).length > 1 ? 'Got it, next' : 'Got it, finish';
  const known = query('#studyKnown');
  known.hidden = !isLesson && !entry.alreadyKnown && statusOf(entry) !== 'new';
  known.textContent = entry.alreadyKnown ? 'Put back in my lessons' : 'I already know this';
  query('#studyUndoSkip').hidden = !justSkipped;
  if (justSkipped) query('#studyUndoSkip').textContent = `Undo skipping ${justSkipped}`;
  const browsing = !isLesson && !trail.length && cameFrom === 'browse';
  query('#studyPrevious').hidden = query('#studyNext').hidden = !browsing;
  const position = kanjiPosition(currentKanji);
  query<HTMLButtonElement>('#studyPrevious').disabled = position <= 0;
  query<HTMLButtonElement>('#studyNext').disabled = position >= allKanji.length - 1;
}

function render(): void {
  renderNavigation();
  // progress updates redraw the page; keep the scroll position and the animation unless the kanji changed
  if (renderedKanji === currentKanji) return;
  renderedKanji = currentKanji;
  prepareAudio([currentKanji]);
  // a failed download is tried again when a word is tapped
  loadDictionary().catch(() => {});
  renderDetails();
  renderGuide();
  showCheck(null);
}

function step(offset: number): void {
  const next = allKanji[kanjiPosition(currentKanji) + offset];
  if (next) studyKanji(next.kanji, 'browse');
}

/** A chip that turns part of the page on or off and remembers it. */
function connectToggle(selector: string, setting: 'furigana' | 'english' | 'grid', bodyClass: string): void {
  const inputs = queryAll<HTMLInputElement>(selector);
  const apply = () => {
    document.body.classList.toggle(bodyClass, !settings[setting]);
    for (const input of inputs) input.checked = settings[setting];
  };
  for (const input of inputs) {
    input.addEventListener('change', () => {
      changeSettings({ [setting]: input.checked } as Partial<Settings>);
      apply();
      layoutPages();
    });
  }
  apply();
}

export function initStudy(): void {
  onShow('study', render);
  query('#studyBack').addEventListener('click', goBack);
  query('#lessonDone').addEventListener('click', finishKanji);
  query('#studyPrevious').addEventListener('click', () => step(-1));
  query('#studyNext').addEventListener('click', () => step(1));
  query('#studyKnown').addEventListener('click', () => {
    if (entryOf(currentKanji).alreadyKnown) {
      setAlreadyKnown(currentKanji, false);
      renderNavigation();
    } else if (isLesson) {
      skipKanji();
    } else {
      setAlreadyKnown(currentKanji, true);
      renderNavigation();
    }
  });
  query('#studyUndoSkip').addEventListener('click', () => {
    if (!justSkipped) return;
    const skipped = justSkipped;
    setAlreadyKnown(skipped, false);
    studyLesson(skipped);
  });

  query('#studyUndo').addEventListener('click', () => studyPad.undo());
  query('#studyClear').addEventListener('click', () => {
    studyPad.clear();
    showCheck(null);
  });
  query('#studyCheckButton').addEventListener('click', () => {
    if (studyPad.strokes.length) showCheck(checkDrawing(studyPad.strokes, currentKanji));
    else query('#studyCheck').textContent = 'Draw the kanji first.';
  });
  query('#guideMenu').addEventListener('change', (event) => {
    changeSettings({ guide: (event.target as HTMLSelectElement).value as GuideMode });
    renderGuide();
  });
  query('#guideReplay').addEventListener('click', renderGuide);
  connectToggle('.toggleGrid', 'grid', 'noGrid');
  connectToggle('#toggleFurigana', 'furigana', 'noFurigana');
  connectToggle('#toggleEnglish', 'english', 'noEnglish');

  connectDefinitions(query('#studyDetails'), () => currentKanji, followKanji);
  query('#studyDetails').addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('.say');
    if (!button) return;
    const word = kanjiInfo(currentKanji).words[Number(button.dataset.word)];
    const sentence = button.dataset.sentence && word.sentences?.[Number(button.dataset.sentence)];
    if (sentence) void speak(currentKanji, { clip: sentence.clip, text: plainSentence(sentence.text) });
    else sayWord(word);
  });
  addEventListener('keydown', (event) => {
    if (getView() !== 'study') return;
    if ((event.ctrlKey || event.metaKey) && event.key === 'z') {
      event.preventDefault();
      studyPad.undo();
    }
  });
}
