/** Every jōyō kanji in a paged chart, coloured by how well it is known. */
import { allKanji, gradeName } from '../data';
import { prefersReducedMotion, escapeHtml, query, queryAll } from '../dom';
import { entries } from '../progress';
import { toHiragana } from '../reading';
import { questionCount, shuffle } from '../quiz';
import { statusOf } from '../schedule';
import { changeSettings, settings } from '../store';
import type { KanjiInfo } from '../types';
import { getView, onShow, show } from '../view';
import { liveQuiz, startQuiz } from './quiz';
import { studyKanji } from './study';

const CELL_SIZE = 62;
let grade = 1;
let page = 0;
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

function renderChart(): void {
  const chart = query('#chart');
  const columns = Math.max(4, Math.floor(chart.clientWidth / CELL_SIZE));
  const rows = Math.max(3, Math.floor(chart.clientHeight / CELL_SIZE));
  const list = shownKanji();
  const perPage = columns * rows;
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  page = Math.min(Math.max(0, page), pages - 1);
  chart.style.setProperty('--columns', String(columns));
  chart.style.setProperty('--rows', String(rows));
  chart.innerHTML = list
    .slice(page * perPage, (page + 1) * perPage)
    .map(
      (info) =>
        `<button type="button" class="jp ${statusOf(entries.get(info.kanji))}" data-kanji="${info.kanji}" title="${escapeHtml(info.meaning)}">${info.kanji}</button>`,
    )
    .join('');
  if (!list.length)
    chart.innerHTML = '<p class="note">Nothing matches. Try a kanji, an English meaning or a reading in kana.</p>';
  query('#pageLabel').textContent = `Page ${page + 1} of ${pages}`;
  query<HTMLButtonElement>('#pagePrevious').disabled = page === 0;
  query<HTMLButtonElement>('#pageNext').disabled = page === pages - 1;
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
    query('#gradeQuizNote').textContent = 'This replaces your unfinished quiz.';
    return;
  }
  const kanjiList = shuffle(allKanji.filter((info) => info.grade === grade)).map((info) => info.kanji);
  startQuiz(settings.gradeQuizSize ? kanjiList.slice(0, settings.gradeQuizSize) : kanjiList, grade);
}

function turnPage(offset: number): void {
  page += offset;
  renderChart();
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
    const kanji = (event.target as Element).closest<HTMLElement>('[data-kanji]')?.dataset.kanji;
    if (kanji) studyKanji(kanji, 'browse');
  });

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
  // swiping sideways flips pages on touch screens
  let touchStartX = 0;
  query('#chart').addEventListener('touchstart', (event) => (touchStartX = event.touches[0].clientX), {
    passive: true,
  });
  query('#chart').addEventListener('touchend', (event) => {
    const distance = event.changedTouches[0].clientX - touchStartX;
    if (Math.abs(distance) > 50) turnPage(distance < 0 ? 1 : -1);
  });
  addEventListener('keydown', (event) => {
    if (getView() !== 'browse' || document.activeElement?.tagName === 'INPUT') return;
    if (event.key === 'ArrowLeft') turnPage(-1);
    if (event.key === 'ArrowRight') turnPage(1);
  });
  query('nav [data-tab=browse]').addEventListener('click', () => show('browse'));
}
