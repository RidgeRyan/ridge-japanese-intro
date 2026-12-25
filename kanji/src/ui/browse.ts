/** Every jōyō kanji in a paged chart, coloured by how well it is known. */
import { allKanji, gradeName } from '../data';
import { prefersReducedMotion, escapeHtml, query, queryAll } from '../dom';
import { entries } from '../progress';
import { toHiragana } from '../reading';
import { questionCount, shuffle } from '../quiz';
import { statusOf } from '../schedule';
import { changeSettings, settings } from '../store';
import type { KanjiInfo } from '../types';
import { SWIPE } from '../pages';
import { getView, onShow, show } from '../view';
import { liveQuiz, startQuiz } from './quiz';
import { studyKanji } from './study';

/** smallest width of a column and height of a row, with the gap after it, in pixels */
const COLUMN_WIDTH = 62;
const ROW_HEIGHT = 54;
/** how much shows of the rows above and below the page, with the gap between them, in pixels */
const EDGE = 22;
let grade = 1;
let page = 0;
let rowsPerPage = 1;
/** set while a button or key scrolls the chart, so that the pages it passes don't count as the open one */
let isGliding = false;
let searchText = '';
/** set after the first tap on Start while another quiz is unfinished */
let replaceArmed = false;

function matchesSearch(info: KanjiInfo, text: string): boolean {
  if ([...text].includes(info.kanji)) return true;
  const lower = text.toLowerCase();
  if ([info.meaning, ...info.also].some((meaning) => ` ${meaning.toLowerCase()}`.includes(` ${lower}`))) return true;
  const kana = toHiragana(text);
  return [...info.on, ...info.kun].some((reading) => toHiragana(reading).replace('.', '') === kana);
}

function shownKanji(): KanjiInfo[] {
  return searchText
    ? allKanji.filter((info) => matchesSearch(info, searchText))
    : allKanji.filter((info) => info.grade === grade);
}

function chartRows(): HTMLElement[] {
  return queryAll('#chart .chartRow');
}

function pageCount(): number {
  return Math.max(1, Math.ceil(chartRows().length / rowsPerPage));
}

/** Where the chart is scrolled to for a page. The first and last page have no edge to show on one side. */
function scrollTopOf(wantedPage: number): number {
  const chart = query('#chart');
  const start = chartRows()[wantedPage * rowsPerPage]?.offsetTop ?? 0;
  return Math.min(Math.max(0, start - EDGE), chart.scrollHeight - chart.clientHeight);
}

/** Bring the rows that are in full view forward, and let the ones cut by an edge fade back. */
function markRows(): void {
  const { scrollTop, clientHeight } = query('#chart');
  const rows = chartRows();
  // measure everything first, so that the browser lays the page out only once
  const areCut = rows.map(
    (row) => row.offsetTop < scrollTop - 4 || row.offsetTop + row.offsetHeight > scrollTop + clientHeight + 4,
  );
  rows.forEach((row, index) => row.classList.toggle('isCut', areCut[index]));
}

function labelPage(): void {
  const pages = pageCount();
  query('#pageLabel').textContent = `Page ${page + 1} of ${pages}`;
  query<HTMLButtonElement>('#pagePrevious').disabled = page === 0;
  query<HTMLButtonElement>('#pageNext').disabled = page === pages - 1;
}

/** Draw the chart again. It stays on the open page if there still is one. */
function renderChart(): void {
  const chart = query('#chart');
  const list = shownKanji();
  const columns = Math.max(4, Math.floor(chart.clientWidth / COLUMN_WIDTH));
  const gap = 6;
  // the edges include the gap to the page
  const pageHeight = chart.clientHeight - 2 * EDGE;
  rowsPerPage = Math.max(2, Math.floor((pageHeight + gap) / ROW_HEIGHT));
  chart.style.setProperty('--columns', String(columns));
  chart.style.setProperty('--row-height', `${Math.floor((pageHeight + gap) / rowsPerPage) - gap}px`);
  let html = '';
  for (let start = 0; start < list.length; start += columns) {
    const buttons = list
      .slice(start, start + columns)
      .map(
        (info) =>
          `<button type="button" class="jp ${statusOf(entries.get(info.kanji))}" data-kanji="${info.kanji}" title="${escapeHtml(info.meaning)}">${info.kanji}</button>`,
      );
    html += `<div class="chartRow">${buttons.join('')}</div>`;
  }
  chart.innerHTML =
    html || '<p class="note">Nothing matches. Try a kanji, an English meaning or a reading in kana.</p>';
  page = Math.min(page, pageCount() - 1);
  isGliding = false;
  chart.scrollTop = scrollTopOf(page);
  markRows();
  labelPage();
  for (const tab of queryAll('#gradeTabs button')) {
    tab.setAttribute('aria-pressed', String(!searchText && Number(tab.dataset.grade) === grade));
  }
  const known = list.filter((info) => statusOf(entries.get(info.kanji)) === 'known').length;
  query('#chartNote').textContent = `${known} of ${list.length} known well`;
}

/** The bar below the chart: how many kanji of the open grade to quiz. */
function renderGradeQuiz(): void {
  const total = allKanji.filter((info) => info.grade === grade).length;
  const size = settings.gradeQuizSize || total;
  const name = gradeName(grade);
  query('#gradeQuizTitle').textContent = `Quiz ${name}`;
  query('#gradeQuizAll').textContent = `All ${total}`;
  for (const input of queryAll<HTMLInputElement>('input[name=gradeQuizSize]')) {
    input.checked = Number(input.value) === settings.gradeQuizSize;
  }
  query('#gradeQuizNote').textContent = `${size} kanji, ${questionCount(size, settings.kinds)} questions`;
  query('#gradeQuizStart').textContent = 'Start quiz';
  replaceArmed = false;
  // a search mixes grades; keep the bar's space so the chart doesn't jump
  query('#gradeQuiz').classList.toggle('away', !!searchText);
}

function startGradeQuiz(): void {
  // an unfinished quiz would be lost, so ask for a second tap
  if (liveQuiz() && !replaceArmed) {
    replaceArmed = true;
    query('#gradeQuizStart').textContent = 'Start anyway';
    query('#gradeQuizNote').textContent = 'Replaces your open quiz.';
    return;
  }
  const kanjiList = shuffle(allKanji.filter((info) => info.grade === grade)).map((info) => info.kanji);
  startQuiz(settings.gradeQuizSize ? kanjiList.slice(0, settings.gradeQuizSize) : kanjiList, grade);
}

/** Scroll to another page, or with 0 back to the open one. */
function turnPage(offset: number): void {
  const wanted = Math.min(Math.max(0, page + offset), pageCount() - 1);
  page = wanted;
  isGliding = true;
  query('#chart').scrollTo({ top: scrollTopOf(page), behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
  labelPage();
}

/** After a swipe, the open page is the one nearest to where the chart stopped. */
function followScroll(): void {
  const { scrollTop } = query('#chart');
  let nearest = 0;
  for (let other = 1; other < pageCount(); other++) {
    if (Math.abs(scrollTopOf(other) - scrollTop) < Math.abs(scrollTopOf(nearest) - scrollTop)) nearest = other;
  }
  if (nearest === page) return;
  page = nearest;
  labelPage();
}

/** The chart follows the finger, and a swipe up or down turns one page, like the frames of the other screens. */
function initSwipes(): void {
  const chart = query('#chart');
  let swipe: { startX: number; startY: number; startScroll: number; startPage: number } | null = null;
  let isVertical = false;
  chart.addEventListener(
    'touchstart',
    (event) => {
      const { clientX, clientY } = event.touches[0];
      swipe =
        event.touches.length > 1
          ? null
          : { startX: clientX, startY: clientY, startScroll: chart.scrollTop, startPage: page };
      isVertical = false;
    },
    { passive: true },
  );
  chart.addEventListener(
    'touchmove',
    (event) => {
      if (!swipe) return;
      const moved = swipe.startY - event.touches[0].clientY;
      isVertical ||= Math.abs(moved) > Math.max(8, Math.abs(event.touches[0].clientX - swipe.startX));
      if (isVertical) chart.scrollTo({ top: swipe.startScroll + moved, behavior: 'instant' });
    },
    { passive: true },
  );
  const endSwipe = (event: TouchEvent) => {
    if (!swipe || !isVertical) return;
    const moved = swipe.startY - event.changedTouches[0].clientY;
    const isTurn = event.type === 'touchend' && Math.abs(moved) >= SWIPE;
    page = swipe.startPage;
    swipe = null;
    turnPage(isTurn ? Math.sign(moved) : 0);
  };
  chart.addEventListener('touchend', endSwipe);
  chart.addEventListener('touchcancel', endSwipe);
}

/** Fade the sides of the grade row that have more grades to scroll to. */
function markHiddenGrades(): void {
  const row = query('#gradeTabs');
  const hiddenWidth = row.scrollWidth - row.clientWidth;
  row.classList.toggle('moreBefore', row.scrollLeft > 2);
  row.classList.toggle('moreAfter', row.scrollLeft < hiddenWidth - 2);
}

/** how much of a label shows when the edge of the screen cuts through it */
const VISIBLE_SHARE = 0.7;

/**
 * Space the grades so that the edge of a narrow screen cuts through a label.
 * If it fell between two grades, nothing would show that the row scrolls.
 */
function spaceGradeTabs(): void {
  const row = query('#gradeTabs');
  if (!row.clientWidth) return;
  const usualPadding = 12;
  row.style.setProperty('--tab-padding', `${usualPadding}px`);
  if (row.scrollWidth > row.clientWidth) {
    const gap = parseFloat(getComputedStyle(row).columnGap);
    const labelWidths = queryAll('#gradeTabs button').map((tab) => tab.offsetWidth - 2 * usualPadding);
    let bestPadding = usualPadding;
    let smallestMiss = Infinity;
    for (let padding = 9; padding <= 18; padding += 0.5) {
      let left = 0;
      for (const labelWidth of labelWidths) {
        const miss = Math.abs(left + padding + labelWidth * VISIBLE_SHARE - row.clientWidth);
        if (miss < smallestMiss) {
          smallestMiss = miss;
          bestPadding = padding;
        }
        left += labelWidth + 2 * padding + gap;
      }
    }
    row.style.setProperty('--tab-padding', `${bestPadding}px`);
  }
  markHiddenGrades();
}

/** Bring a grade near the middle of the row, with a later grade cut by the edge to show there are more. */
function showGradeTab(tab: HTMLElement): void {
  const row = query('#gradeTabs');
  const tabLeft = tab.offsetLeft - row.offsetLeft;
  const centered = tabLeft - (row.clientWidth - tab.offsetWidth) / 2;
  const padding = parseFloat(getComputedStyle(tab).paddingLeft);
  const cutPositions = queryAll('#gradeTabs button')
    .map((other) => {
      const labelWidth = other.offsetWidth - 2 * padding;
      return other.offsetLeft - row.offsetLeft + padding + labelWidth * VISIBLE_SHARE - row.clientWidth;
    })
    // the chosen grade has to stay in full view
    .filter((left) => left <= tabLeft && left + row.clientWidth >= tabLeft + tab.offsetWidth)
    .sort((first, second) => Math.abs(first - centered) - Math.abs(second - centered));
  const farthest = row.scrollWidth - row.clientWidth;
  // near the end of the row there is nothing left to hint at
  const left = centered >= farthest ? farthest : (cutPositions[0] ?? centered);
  row.scrollTo({ left, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

export function initBrowse(): void {
  query('#gradeTabs').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    .map((number) => `<button type="button" data-grade="${number}">${gradeName(number)}</button>`)
    .join('');
  onShow('browse', () => {
    renderChart();
    renderGradeQuiz();
  });
  query('#gradeQuizStart').addEventListener('click', startGradeQuiz);
  for (const input of queryAll<HTMLInputElement>('input[name=gradeQuizSize]')) {
    input.addEventListener('change', () => {
      changeSettings({ gradeQuizSize: Number(input.value) });
      renderGradeQuiz();
    });
  }
  new ResizeObserver(() => getView() === 'browse' && renderChart()).observe(query('#chart'));
  query('#gradeTabs').addEventListener('scroll', markHiddenGrades, { passive: true });
  new ResizeObserver(spaceGradeTabs).observe(query('#gradeTabs'));
  // the labels change width once their font has loaded
  void document.fonts?.ready.then(spaceGradeTabs);
  query('#gradeTabs').addEventListener('click', (event) => {
    const tab = (event.target as Element).closest<HTMLElement>('[data-grade]');
    if (!tab) return;
    grade = Number(tab.dataset.grade);
    showGradeTab(tab);
    page = 0;
    searchText = query<HTMLInputElement>('#chartSearch').value = '';
    renderChart();
    renderGradeQuiz();
  });
  query<HTMLInputElement>('#chartSearch').addEventListener('input', (event) => {
    searchText = (event.target as HTMLInputElement).value.trim();
    page = 0;
    renderChart();
    renderGradeQuiz();
  });
  query('#pagePrevious').addEventListener('click', () => turnPage(-1));
  query('#pageNext').addEventListener('click', () => turnPage(1));
  query('#chart').addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-kanji]');
    if (!button) return;
    // a tap on the edge of another page goes there
    const row = button.parentElement!;
    const rowPage = Math.floor(chartRows().indexOf(row) / rowsPerPage);
    if (row.classList.contains('isCut') && rowPage !== page) turnPage(rowPage - page);
    else studyKanji(button.dataset.kanji!, 'browse');
  });
  initSwipes();
  let scrollTimer = 0;
  query('#chart').addEventListener(
    'scroll',
    () => {
      markRows();
      if (!isGliding) followScroll();
      clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        isGliding = false;
        followScroll();
      }, 120);
    },
    { passive: true },
  );

  // the mouse wheel flips whole pages
  let wheelLockedUntil = 0;
  let wheelDistance = 0;
  query('#chart').addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const now = Date.now();
      if (now < wheelLockedUntil) return;
      wheelDistance += event.deltaY + event.deltaX;
      if (Math.abs(wheelDistance) < 30) return;
      turnPage(wheelDistance > 0 ? 1 : -1);
      wheelDistance = 0;
      wheelLockedUntil = now + 260;
    },
    { passive: false },
  );
  addEventListener('keydown', (event) => {
    if (getView() !== 'browse' || document.activeElement?.tagName === 'INPUT') return;
    const isBack = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
    if (!isBack && event.key !== 'ArrowDown' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    turnPage(isBack ? -1 : 1);
  });
  query('nav [data-tab=browse]').addEventListener('click', () => show('browse'));
}
