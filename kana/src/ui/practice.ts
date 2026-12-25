import { checkDrawing, grader } from '../check';
import { escapeHtml, prefersReducedMotion, query, queryAll } from '../dom';
import { ALL_KANA, inScript, toHiragana, toKatakana } from '../kana';
import { createPad } from '../pad';
import { revealOnPage } from '../pages';
import { KEYS, store } from '../store';
import { onShow, show, state } from '../state';
import { practiceSpeak, speak } from '../speech';
import type { Kana, Script, Stroke } from '../types';

const practicePad = createPad(query<HTMLCanvasElement>('#pPad'));

/** Guide modes from the guide menu. */
const GUIDE = { none: 0, kana: 1, strokeOrder: 2, animated: 3 } as const;

/* ---------- guides ---------- */

let guideKana: string | null = null;
let measuringContext: CanvasRenderingContext2D | null = null;

function boundsOf(strokes: Stroke[]) {
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [pointX, pointY] of strokes.flat()) {
    bounds.minX = Math.min(bounds.minX, pointX);
    bounds.minY = Math.min(bounds.minY, pointY);
    bounds.maxX = Math.max(bounds.maxX, pointX);
    bounds.maxY = Math.max(bounds.maxY, pointY);
  }
  return bounds;
}

/**
 * Draw the faint kana guide in the same 0..109 box as the KanjiVG stroke-order guide,
 * scaled and centred to that kana's strokes so both guides line up exactly.
 */
function placeKanaGuide(kana: string): void {
  guideKana = kana;
  const guideText = query('#pGuide');
  guideText.textContent = kana;
  const strokes = grader.referenceStrokes(kana);
  if (!strokes) {
    guideText.setAttribute('font-size', '80');
    guideText.setAttribute('x', '54.5');
    guideText.setAttribute('y', '54.5');
    return;
  }
  const target = boundsOf(strokes);
  // allow for the width of the stroke-order lines
  const lineAllowance = 1.6;
  target.minX -= lineAllowance;
  target.minY -= lineAllowance;
  target.maxX += lineAllowance;
  target.maxY += lineAllowance;

  // measure the glyph's ink at 100px
  measuringContext ??= document.createElement('canvas').getContext('2d');
  if (!measuringContext) return;
  measuringContext.font = '100px "Klee One"';
  const metrics = measuringContext.measureText(kana);
  const glyphLeft = -metrics.actualBoundingBoxLeft;
  const glyphRight = metrics.actualBoundingBoxRight;
  const glyphTop = -metrics.actualBoundingBoxAscent;
  const glyphBottom = metrics.actualBoundingBoxDescent;

  const scale =
    Math.max(target.maxX - target.minX, target.maxY - target.minY) /
    Math.max(glyphRight - glyphLeft, glyphBottom - glyphTop, 1);
  const textX = (target.minX + target.maxX) / 2 - ((glyphLeft + glyphRight) / 2) * scale;
  const textY = (target.minY + target.maxY) / 2 - ((glyphTop + glyphBottom) / 2) * scale;
  guideText.setAttribute('font-size', (100 * scale).toFixed(2));
  guideText.setAttribute('x', textX.toFixed(2));
  guideText.setAttribute('y', textY.toFixed(2));
}

/** SVG path through a stroke's points, smoothed with quadratic curves. */
function strokePath(stroke: Stroke): string {
  let path = `M${stroke[0][0]} ${stroke[0][1]}`;
  for (let index = 1; index < stroke.length - 1; index++) {
    const midX = ((stroke[index][0] + stroke[index + 1][0]) / 2).toFixed(1);
    const midY = ((stroke[index][1] + stroke[index + 1][1]) / 2).toFixed(1);
    path += `Q${stroke[index][0]} ${stroke[index][1]} ${midX} ${midY}`;
  }
  const last = stroke[stroke.length - 1];
  return path + `L${last[0]} ${last[1]}`;
}

/** Stroke-order guide: each stroke with a numbered start dot, animated one after another by CSS. */
function drawStrokeOrder(kana: string): void {
  const strokes = grader.referenceStrokes(kana) || [];
  // combos are drawn smaller, so their dots are too
  const dotScale = kana.length > 1 ? 0.6 : 1;
  let delay = 0;
  query('#pOrder').innerHTML = strokes
    .map((stroke, index) => {
      let length = 0;
      for (let pointIndex = 1; pointIndex < stroke.length; pointIndex++) {
        length += Math.hypot(
          stroke[pointIndex][0] - stroke[pointIndex - 1][0],
          stroke[pointIndex][1] - stroke[pointIndex - 1][1],
        );
      }
      const duration = Math.max(0.25, length / 90);
      const timing = `--delay:${delay.toFixed(2)}s;--duration:${duration.toFixed(2)}s`;
      delay += duration + 0.25;
      const [startX, startY] = stroke[0];
      return (
        `<path pathLength="1" d="${strokePath(stroke)}" style="${timing}"/>` +
        `<g style="${timing}"><circle cx="${startX}" cy="${startY}" r="${4 * dotScale}"/>` +
        `<text x="${startX}" y="${startY}" style="font-size:${5 * dotScale}px">${index + 1}</text></g>`
      );
    })
    .join('');
}

/* ---------- the kana chart, paged sideways ---------- */

interface ChartPage {
  title: string;
  columns: number;
  rows: number;
  /** null leaves a gap */
  cells: (Kana | null)[];
}

const PAGES: ChartPage[] = (() => {
  // gojūon layout: gaps where the や and わ rows have no kana
  const basic: (Kana | null)[] = [];
  for (const kana of ALL_KANA.filter((entry) => entry.set === 'basic')) {
    basic.push(kana);
    if (kana.hiragana === 'や' || kana.hiragana === 'ゆ') basic.push(null);
    if (kana.hiragana === 'わ') basic.push(null, null, null);
  }
  const startOrder = 'きぎしじちにひびぴみり';
  const combos = ALL_KANA.filter((entry) => entry.set === 'combo').sort(
    (first, second) =>
      startOrder.indexOf(first.hiragana[0]) - startOrder.indexOf(second.hiragana[0]) ||
      'ゃゅょ'.indexOf(first.hiragana[1]) - 'ゃゅょ'.indexOf(second.hiragana[1]),
  );
  return [
    { title: 'あ–な', columns: 5, rows: 5, cells: basic.slice(0, 25) },
    { title: 'は–ん', columns: 6, rows: 5, cells: basic.slice(25) },
    { title: 'が–ぽ', columns: 5, rows: 5, cells: ALL_KANA.filter((entry) => entry.set === 'dakuten') },
    { title: 'きゃ–ちょ', columns: 5, rows: 3, cells: combos.slice(0, 15) },
    { title: 'にゃ–りょ', columns: 6, rows: 3, cells: combos.slice(15) },
  ];
})();

/** The romaji of a page's first and last kana, such as "a–na". */
function pageRomaji(page: ChartPage): string {
  return page.title
    .split('–')
    .map((hiragana) => page.cells.find((kana) => kana?.hiragana === hiragana)?.romaji)
    .join('–');
}

function chartScroller(): HTMLElement {
  return query('#pScroll');
}

let chartScript: Script | null = null;

/** Rebuild the chart only when the script changes, so the scroll position stays put. */
function renderChart(): void {
  const practice = state.practice;
  const scroller = chartScroller();
  if (chartScript === practice.script && scroller.children.length) return;
  const scrollLeft = scroller.scrollLeft;
  chartScript = practice.script;
  scroller.innerHTML = PAGES.map((page) => {
    const cells = page.cells.map((kana) =>
      kana
        ? `<button type="button" data-kana-index="${ALL_KANA.indexOf(kana)}" aria-pressed="false" aria-label="${kana.romaji}" class="gd"><span class="g${kana.set === 'combo' ? ' combo' : ''}">${inScript(kana, practice.script)}</span><span class="tileRomaji" aria-hidden="true">${kana.romaji}</span></button>`
        : '<button type="button" tabindex="-1" aria-hidden="true"></button>',
    );
    return `<section class="pg" aria-label="${page.title}"><div class="grid jp" style="--columns:${page.columns};--rows:${page.rows}">${cells.join('')}</div></section>`;
  }).join('');
  query('#pgTabs').innerHTML = PAGES.map(
    (page, index) =>
      `<button type="button" data-page="${index}" aria-label="Page ${index + 1}">${practice.script === 'katakana' ? toKatakana(page.title) : page.title}<span class="tabRomaji" aria-hidden="true">${pageRomaji(page)}</span></button>`,
  ).join('');
  scroller.style.scrollBehavior = 'auto';
  scroller.scrollLeft = scrollLeft;
  scroller.style.scrollBehavior = '';
  markCurrentPage();
}

function currentPage(): number {
  const scroller = chartScroller();
  return Math.round(scroller.scrollLeft / (scroller.clientWidth || 1));
}

function markCurrentPage(): void {
  const page = currentPage();
  for (const tab of queryAll('#pgTabs button'))
    tab.setAttribute('aria-current', String(Number(tab.dataset.page) === page));
  query<HTMLButtonElement>('#pgPrev').disabled = page <= 0;
  query<HTMLButtonElement>('#pgNext').disabled = page >= PAGES.length - 1;
}

let pageAnimation = 0;
/** Flip to a page with a short ease-out (scroll snapping is paused while it runs). */
function goToPage(requested: number): void {
  const scroller = chartScroller();
  const page = Math.max(0, Math.min(PAGES.length - 1, requested));
  const from = scroller.scrollLeft;
  const to = page * scroller.clientWidth;
  cancelAnimationFrame(pageAnimation);
  if (from === to || prefersReducedMotion()) {
    scroller.scrollLeft = to;
    markCurrentPage();
    return;
  }
  scroller.style.scrollSnapType = 'none';
  scroller.style.scrollBehavior = 'auto';
  const startTime = performance.now();
  const durationMs = 180;
  const step = (now: number) => {
    const progress = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - (1 - progress) ** 3;
    scroller.scrollLeft = from + (to - from) * eased;
    if (progress < 1) {
      pageAnimation = requestAnimationFrame(step);
    } else {
      scroller.style.scrollSnapType = '';
      scroller.style.scrollBehavior = '';
      markCurrentPage();
    }
  };
  pageAnimation = requestAnimationFrame(step);
}

/** Scroll the chart to the page holding a kana, without animating. */
function jumpToKana(kanaIndex: number): void {
  const page = PAGES.findIndex((chartPage) => chartPage.cells.includes(ALL_KANA[kanaIndex]));
  if (page < 0) return;
  requestAnimationFrame(() => {
    const scroller = chartScroller();
    scroller.style.scrollBehavior = 'auto';
    scroller.scrollLeft = page * scroller.clientWidth;
    scroller.style.scrollBehavior = '';
    markCurrentPage();
  });
}

/* ---------- page ---------- */

function currentKana(): Kana {
  return ALL_KANA[state.practice.index] || ALL_KANA[0];
}

function renderPractice(): void {
  query('#pRes').textContent = '';
  const practice = state.practice;
  const kana = currentKana();
  const shown = inScript(kana, practice.script);
  placeKanaGuide(shown);
  query<HTMLSelectElement>('#pTrace').value = String(practice.guideMode);
  query<HTMLButtonElement>('#pReplay').disabled = practice.guideMode !== GUIDE.animated;
  const strokeOrder = query('#pOrder');
  strokeOrder.classList.toggle('still', practice.guideMode === GUIDE.strokeOrder);
  strokeOrder.classList.toggle('hide', practice.guideMode < GUIDE.strokeOrder);
  if (practice.guideMode >= GUIDE.strokeOrder) drawStrokeOrder(shown);
  query('#pGuide').classList.toggle('hide', practice.guideMode !== GUIDE.kana);
  query('#pRom').textContent = kana.romaji;
  query<HTMLInputElement>(`input[name=practiceScript][value=${practice.script}]`).checked = true;
  renderChart();
  for (const button of queryAll('#pScroll [data-kana-index]')) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.kanaIndex) === practice.index));
  }
}

/** The guide to go back to when the guide and the chart are shown again. */
let shownGuide: number = GUIDE.kana;

/**
 * Pick a guide. The chart gives the answer away as much as a guide does, so having no guide hides both, to draw from
 * memory. Hovering the chart peeks, and on phones it stays visible on its own page (see styles.css).
 */
function setGuide(guideMode: number): void {
  state.practice.guideMode = guideMode;
  const hidden = guideMode === GUIDE.none;
  if (!hidden) shownGuide = guideMode;
  document.body.classList.toggle('hidech', hidden);
  store.set(KEYS.hideChart, hidden);
  const button = query('#pHide');
  button.setAttribute('aria-pressed', String(hidden));
  button.dataset.tip = hidden ? 'Show the guide and chart' : 'Hide the guide and chart';
  button.setAttribute('aria-label', button.dataset.tip);
}

function pickKana(kanaIndex: number): void {
  state.practice.index = kanaIndex;
  practicePad.clear();
  renderPractice();
  practiceSpeak(ALL_KANA[kanaIndex].hiragana);
}

function checkPracticeDrawing(): void {
  const strokes = practicePad.strokes;
  const output = query('#pRes');
  if (!strokes.length) {
    output.textContent = 'Draw the kana first.';
    return;
  }
  const result = checkDrawing(strokes, inScript(currentKana(), state.practice.script));
  if (!result) {
    output.textContent = 'Could not check this one.';
  } else if (result.passed) {
    output.textContent = 'Looks right' + (result.notes.length ? ' (' + result.notes.join(', ') + ')' : '') + '.';
  } else if (result.looksLike) {
    output.innerHTML = `Looks more like <span class="jp" style="font-size:20px;color:var(--ink)">${escapeHtml(result.looksLike)}</span>. Check the shape and stroke order.`;
  } else {
    output.textContent = 'Not close enough. Check the shape and stroke order.';
  }
}

/** Open practice on a kana, e.g. from "Missed lately". */
export function practiseKana(kana: string): void {
  const hiragana = toHiragana(kana);
  const kanaIndex = ALL_KANA.findIndex((entry) => entry.hiragana === hiragana);
  if (kanaIndex < 0) return;
  state.practice.script = kana === hiragana ? 'hiragana' : 'katakana';
  state.practice.index = kanaIndex;
  practicePad.clear();
  show('practice');
  jumpToKana(kanaIndex);
  practiceSpeak(hiragana);
}

function initToggles(): void {
  // romaji under each kana and page name, for finding a kana by its sound
  const romajiButton = query('#pRomaji');
  const setRomajiShown = (shown: boolean) => {
    document.body.classList.toggle('showRomaji', shown);
    store.set(KEYS.romaji, shown);
    romajiButton.setAttribute('aria-pressed', String(shown));
    romajiButton.dataset.tip = shown ? 'Hide romaji on the chart' : 'Show romaji on the chart';
  };
  setRomajiShown(store.get(KEYS.romaji, false));
  romajiButton.addEventListener('click', () => setRomajiShown(!document.body.classList.contains('showRomaji')));

  if (store.get<boolean>(KEYS.hideChart, false)) setGuide(GUIDE.none);
  query('#pHide').addEventListener('click', () => {
    setGuide(state.practice.guideMode === GUIDE.none ? shownGuide : GUIDE.none);
    renderPractice();
  });

  // grid lines on both drawing pads
  const setGrid = (visible: boolean) => {
    document.body.classList.toggle('nogrid', !visible);
    store.set(KEYS.grid, visible);
    query('#pGrid').textContent = visible ? 'Grid: on' : 'Grid: off';
    query('#pGrid').setAttribute('aria-pressed', String(visible));
    query<HTMLInputElement>('#gridOn').checked = visible;
  };
  setGrid(store.get<boolean>(KEYS.grid, true));
  query('#pGrid').addEventListener('click', () => setGrid(document.body.classList.contains('nogrid')));
  query('#gridOn').addEventListener('change', (event) => {
    event.stopPropagation(); // not part of the quiz settings form
    setGrid((event.target as HTMLInputElement).checked);
  });
}

function initChartNavigation(): void {
  query('#pScroll').addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-kana-index]');
    if (!button) return;
    pickKana(Number(button.dataset.kanaIndex));
    // on narrow screens the pad is above the chart, so bring it into view
    const title = query('#vPrac .ptitle');
    if (!revealOnPage(title) && matchMedia('(max-width:760px)').matches) {
      title.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
  });

  let scrollTimer = 0;
  query('#pScroll').addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(markCurrentPage, 80);
  });

  // the mouse wheel flips whole pages
  let wheelLockedUntil = 0;
  let wheelDistance = 0;
  query('#pScroll').addEventListener(
    'wheel',
    (event) => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return; // sideways trackpad swipe: let it scroll
      event.preventDefault();
      const now = Date.now();
      if (now < wheelLockedUntil) return;
      wheelDistance += event.deltaY;
      if (Math.abs(wheelDistance) < 30) return;
      const direction = wheelDistance > 0 ? 1 : -1;
      wheelDistance = 0;
      wheelLockedUntil = now + 260;
      goToPage(currentPage() + direction);
    },
    { passive: false },
  );

  query('#pgTabs').addEventListener('click', (event) => {
    const tab = (event.target as Element).closest<HTMLElement>('[data-page]');
    if (tab) goToPage(Number(tab.dataset.page));
  });
  query('#pgPrev').addEventListener('click', () => goToPage(currentPage() - 1));
  query('#pgNext').addEventListener('click', () => goToPage(currentPage() + 1));
  addEventListener('keydown', (event) => {
    const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '');
    if (state.view !== 'practice' || typing) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToPage(currentPage() - 1);
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToPage(currentPage() + 1);
    }
  });
}

export function initPractice(): void {
  onShow('practice', renderPractice);
  initToggles();
  initChartNavigation();
  // re-fit the kana guide once the font has loaded
  document.fonts
    ?.load('100px "Klee One"', 'あア')
    .then(() => guideKana && placeKanaGuide(guideKana))
    .catch(() => {});

  query('#pSay').addEventListener('click', () => speak(currentKana().hiragana));
  query('#pCheck').addEventListener('click', checkPracticeDrawing);
  query('#pUndo').addEventListener('click', () => practicePad.undo());
  query('#pClr').addEventListener('click', () => practicePad.clear());
  query('#pReplay').addEventListener('click', () => drawStrokeOrder(inScript(currentKana(), state.practice.script)));
  query('#pTrace').addEventListener('change', (event) => {
    setGuide(Number((event.target as HTMLSelectElement).value));
    renderPractice();
  });
  query('#pRand').addEventListener('click', () => pickKana(Math.floor(Math.random() * ALL_KANA.length)));
  for (const radio of queryAll<HTMLInputElement>('input[name=practiceScript]')) {
    radio.addEventListener('change', () => {
      state.practice.script = radio.value as Script;
      practicePad.clear();
      renderPractice();
    });
  }
  query('#tabPrac').addEventListener('click', () => {
    practicePad.clear();
    show('practice');
  });
}
