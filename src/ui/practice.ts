import { grader, autoCheck } from '../check';
import { $, $$, esc, reducedMotion } from '../dom';
import { ALL, conv, kata, toHira } from '../kana';
import { createPad } from '../pad';
import { store } from '../store';
import { S, onShow, show } from '../state';
import { practiceSpeak, speak } from '../speech';
import type { Kana, Script } from '../types';

const practicePad = createPad($<HTMLCanvasElement>('#pPad'));

/* ---------- guides ---------- */

let guideKana: string | null = null;
let measureCtx: CanvasRenderingContext2D | null = null;

/**
 * Draw the faint kana guide in the same 0..109 box as the KanjiVG stroke-order guide,
 * scaled and centred to that kana's strokes so both guides line up exactly.
 */
function placeGuide(k: string): void {
  guideKana = k;
  const text = $('#pGuide');
  text.textContent = k;
  const strokes = grader.refRaw(k);
  if (!strokes) {
    text.setAttribute('font-size', '80');
    text.setAttribute('x', '54.5');
    text.setAttribute('y', '54.5');
    return;
  }
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (const s of strokes)
    for (const [x, y] of s) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  // allow for the stroke-order line width
  const pad = 1.6;
  x0 -= pad;
  y0 -= pad;
  x1 += pad;
  y1 += pad;

  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return;
  measureCtx.font = '100px "Klee One"';
  const m = measureCtx.measureText(k);
  const fx0 = -m.actualBoundingBoxLeft,
    fx1 = m.actualBoundingBoxRight;
  const fy0 = -m.actualBoundingBoxAscent,
    fy1 = m.actualBoundingBoxDescent;
  const scale = Math.max(x1 - x0, y1 - y0) / Math.max(fx1 - fx0, fy1 - fy0, 1);
  text.setAttribute('font-size', (100 * scale).toFixed(2));
  text.setAttribute('x', ((x0 + x1) / 2 - ((fx0 + fx1) / 2) * scale).toFixed(2));
  text.setAttribute('y', ((y0 + y1) / 2 - ((fy0 + fy1) / 2) * scale).toFixed(2));
}

/** Stroke-order guide: each stroke as a path with a numbered start dot, animated one after another by CSS. */
function drawOrder(k: string): void {
  const strokes = grader.refRaw(k) || [];
  const toPath = (s: number[][]) => {
    let d = `M${s[0][0]} ${s[0][1]}`;
    for (let i = 1; i < s.length - 1; i++) {
      d += `Q${s[i][0]} ${s[i][1]} ${((s[i][0] + s[i + 1][0]) / 2).toFixed(1)} ${((s[i][1] + s[i + 1][1]) / 2).toFixed(1)}`;
    }
    const last = s[s.length - 1];
    return d + `L${last[0]} ${last[1]}`;
  };
  const dotScale = k.length > 1 ? 0.6 : 1;
  let t = 0;
  $('#pOrder').innerHTML = strokes
    .map((s, i) => {
      let L = 0;
      for (let j = 1; j < s.length; j++) L += Math.hypot(s[j][0] - s[j - 1][0], s[j][1] - s[j - 1][1]);
      const duration = Math.max(0.25, L / 90);
      const timing = `--t:${t.toFixed(2)}s;--d:${duration.toFixed(2)}s`;
      t += duration + 0.25;
      return (
        `<path pathLength="1" d="${toPath(s)}" style="${timing}"/>` +
        `<g style="${timing}"><circle cx="${s[0][0]}" cy="${s[0][1]}" r="${4 * dotScale}"/>` +
        `<text x="${s[0][0]}" y="${s[0][1]}" style="font-size:${5 * dotScale}px">${i + 1}</text></g>`
      );
    })
    .join('');
}

/* ---------- the kana chart, paged sideways ---------- */

interface Page {
  title: string;
  cols: number;
  rows: number;
  cells: (Kana | null)[];
}

const PAGES: Page[] = (() => {
  // gojūon layout: gaps where や, ゆ and わ rows have no kana
  const basic: (Kana | null)[] = [];
  for (const y of ALL.filter((k) => k.set === 'basic')) {
    basic.push(y);
    if (y.h === 'や' || y.h === 'ゆ') basic.push(null);
    if (y.h === 'わ') basic.push(null, null, null);
  }
  const order = 'きぎしじちにひびぴみり';
  const combos = ALL.filter((k) => k.set === 'combo').sort(
    (a, b) => order.indexOf(a.h[0]) - order.indexOf(b.h[0]) || 'ゃゅょ'.indexOf(a.h[1]) - 'ゃゅょ'.indexOf(b.h[1]),
  );
  return [
    { title: 'あ–な', cols: 5, rows: 5, cells: basic.slice(0, 25) },
    { title: 'は–ん', cols: 6, rows: 5, cells: basic.slice(25) },
    { title: 'が–ぽ', cols: 5, rows: 5, cells: ALL.filter((k) => k.set === 'dak') },
    { title: 'きゃ–ちょ', cols: 5, rows: 3, cells: combos.slice(0, 15) },
    { title: 'にゃ–りょ', cols: 6, rows: 3, cells: combos.slice(15) },
  ];
})();

const scroller = () => $('#pScroll');
let chartScript: Script | null = null;

/** Rebuild the chart only when the script changes, so the scroll position stays put. */
function renderChart(): void {
  const p = S.prac,
    sc = scroller();
  if (chartScript === p.sc && sc.children.length) return;
  const left = sc.scrollLeft;
  chartScript = p.sc;
  sc.innerHTML = PAGES.map((pg) => {
    const cells = pg.cells.map((y) =>
      y
        ? `<button type="button" data-p="${ALL.indexOf(y)}" aria-pressed="false" aria-label="${y.r}" class="gd"><span class="g${y.set === 'combo' ? ' combo' : ''}">${conv(y, p.sc)}</span></button>`
        : '<button type="button" tabindex="-1" aria-hidden="true"></button>',
    );
    return `<section class="pg" aria-label="${pg.title}"><div class="grid jp" style="--cols:${pg.cols};--rows:${pg.rows}">${cells.join('')}</div></section>`;
  }).join('');
  $('#pgTabs').innerHTML = PAGES.map(
    (pg, i) =>
      `<button type="button" data-pg="${i}" aria-label="Page ${i + 1}">${p.sc === 'k' ? kata(pg.title) : pg.title}</button>`,
  ).join('');
  sc.style.scrollBehavior = 'auto';
  sc.scrollLeft = left;
  sc.style.scrollBehavior = '';
  markPage();
}

const pageIndex = (): number => {
  const sc = scroller();
  return Math.round(sc.scrollLeft / (sc.clientWidth || 1));
};

function markPage(): void {
  const i = pageIndex();
  for (const b of $$('#pgTabs button')) b.setAttribute('aria-current', String(Number(b.dataset.pg) === i));
  $<HTMLButtonElement>('#pgPrev').disabled = i <= 0;
  $<HTMLButtonElement>('#pgNext').disabled = i >= PAGES.length - 1;
  S.prac.pg = i;
}

let pageAnim = 0;
/** Flip to a page with a short ease-out (scroll-snap is paused while it runs). */
function goToPage(target: number): void {
  const sc = scroller();
  const i = Math.max(0, Math.min(PAGES.length - 1, target));
  const from = sc.scrollLeft,
    to = i * sc.clientWidth;
  cancelAnimationFrame(pageAnim);
  if (from === to || reducedMotion()) {
    sc.scrollLeft = to;
    markPage();
    return;
  }
  sc.style.scrollSnapType = 'none';
  sc.style.scrollBehavior = 'auto';
  const t0 = performance.now(),
    DURATION = 180;
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / DURATION),
      eased = 1 - (1 - k) ** 3;
    sc.scrollLeft = from + (to - from) * eased;
    if (k < 1) pageAnim = requestAnimationFrame(step);
    else {
      sc.style.scrollSnapType = '';
      sc.style.scrollBehavior = '';
      markPage();
    }
  };
  pageAnim = requestAnimationFrame(step);
}

/** Scroll the chart to the page holding a kana, without animating. */
function jumpToKana(index: number): void {
  const page = PAGES.findIndex((p) => p.cells.includes(ALL[index]));
  if (page < 0) return;
  requestAnimationFrame(() => {
    const sc = scroller();
    sc.style.scrollBehavior = 'auto';
    sc.scrollLeft = page * sc.clientWidth;
    sc.style.scrollBehavior = '';
    markPage();
  });
}

/* ---------- page ---------- */

const currentKana = (): Kana => ALL[S.prac.i] || ALL[0];

function renderPractice(): void {
  $('#pRes').textContent = '';
  const p = S.prac,
    x = currentKana(),
    k = conv(x, p.sc);
  placeGuide(k);
  $<HTMLSelectElement>('#pTrace').value = String(p.gm);
  $<HTMLButtonElement>('#pReplay').disabled = p.gm !== 3;
  const order = $('#pOrder');
  order.classList.toggle('still', p.gm === 2);
  order.classList.toggle('hide', p.gm < 2);
  if (p.gm >= 2) drawOrder(k);
  $('#pGuide').classList.toggle('hide', p.gm !== 1);
  $('#pRom').textContent = x.r;
  $<HTMLInputElement>(`input[name=ps][value=${p.sc}]`).checked = true;
  renderChart();
  for (const b of $$('#pScroll [data-p]')) b.setAttribute('aria-pressed', String(Number(b.dataset.p) === p.i));
}

function pick(index: number): void {
  S.prac.i = index;
  practicePad.clear();
  renderPractice();
  practiceSpeak(ALL[index].h);
}

function checkDrawing(): void {
  const strokes = practicePad.strokes,
    out = $('#pRes');
  if (!strokes.length) {
    out.textContent = 'Draw the kana first.';
    return;
  }
  const a = autoCheck(strokes, conv(currentKana(), S.prac.sc));
  out.innerHTML = !a
    ? 'Could not check this one.'
    : a.ok
      ? 'Looks right' + (a.notes.length ? ' (' + a.notes.join(', ') + ')' : '') + '.'
      : a.looks
        ? `Looks more like <span class="jp" style="font-size:20px;color:var(--ink)">${esc(a.looks)}</span>. Check the shape and stroke order.`
        : 'Not close enough. Check the shape and stroke order.';
}

/** Open practice on a kana, e.g. from "Missed lately". */
export function practise(kana: string): void {
  const h = toHira(kana),
    i = ALL.findIndex((x) => x.h === h);
  if (i < 0) return;
  S.prac.sc = kana === h ? 'h' : 'k';
  S.prac.i = i;
  practicePad.clear();
  show('prac');
  jumpToKana(i);
  practiceSpeak(h);
}

function initToggles(): void {
  // hide the chart so you draw from memory; hovering it peeks (see styles.css)
  const setHidden = (on: boolean) => {
    document.body.classList.toggle('hidech', on);
    store.set('kq.hidech', on);
    const b = $('#pHide');
    b.setAttribute('aria-pressed', String(on));
    b.dataset.tip = on ? 'Show the chart' : 'Hide the chart (hover to peek)';
    b.setAttribute('aria-label', on ? 'Show the kana chart' : 'Hide the kana chart');
  };
  setHidden(store.get<boolean>('kq.hidech', false) === true);
  $('#pHide').addEventListener('click', () => setHidden(!document.body.classList.contains('hidech')));

  // grid lines on both drawing pads
  const setGrid = (on: boolean) => {
    document.body.classList.toggle('nogrid', !on);
    store.set('kq.grid', on);
    $('#pGrid').textContent = on ? 'Grid: on' : 'Grid: off';
    $('#pGrid').setAttribute('aria-pressed', String(on));
    $<HTMLInputElement>('#gridOn').checked = on;
  };
  setGrid(store.get<boolean>('kq.grid', true) !== false);
  $('#pGrid').addEventListener('click', () => setGrid(document.body.classList.contains('nogrid')));
  $('#gridOn').addEventListener('change', (e) => {
    e.stopPropagation();
    setGrid((e.target as HTMLInputElement).checked);
  });
}

export function initPractice(): void {
  onShow('prac', renderPractice);
  initToggles();
  // re-fit the kana guide once the font has loaded
  document.fonts
    ?.load('100px "Klee One"', 'あア')
    .then(() => guideKana && placeGuide(guideKana))
    .catch(() => {});

  $('#pScroll').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-p]');
    if (!b) return;
    pick(Number(b.dataset.p));
    if (matchMedia('(max-width:760px)').matches) {
      $('#vPrac .ptitle').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
  });
  let scrollTimer = 0;
  $('#pScroll').addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(markPage, 80);
  });
  // the mouse wheel flips whole pages
  let wheelLock = 0,
    wheelAcc = 0;
  $('#pScroll').addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // trackpad sideways swipe: let it scroll
      e.preventDefault();
      const now = Date.now();
      if (now < wheelLock) return;
      wheelAcc += e.deltaY;
      if (Math.abs(wheelAcc) < 30) return;
      const dir = wheelAcc > 0 ? 1 : -1;
      wheelAcc = 0;
      wheelLock = now + 260;
      goToPage(pageIndex() + dir);
    },
    { passive: false },
  );
  $('#pgTabs').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-pg]');
    if (b) goToPage(Number(b.dataset.pg));
  });
  $('#pgPrev').addEventListener('click', () => goToPage(pageIndex() - 1));
  $('#pgNext').addEventListener('click', () => goToPage(pageIndex() + 1));
  addEventListener('keydown', (e) => {
    if (S.view !== 'prac' || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goToPage(pageIndex() - 1);
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goToPage(pageIndex() + 1);
    }
  });

  $('#pSay').addEventListener('click', () => speak(currentKana().h));
  $('#pCheck').addEventListener('click', checkDrawing);
  $('#pUndo').addEventListener('click', () => practicePad.undo());
  $('#pClr').addEventListener('click', () => practicePad.clear());
  $('#pReplay').addEventListener('click', () => drawOrder(conv(currentKana(), S.prac.sc)));
  $('#pTrace').addEventListener('change', (e) => {
    S.prac.gm = Number((e.target as HTMLSelectElement).value);
    renderPractice();
  });
  $('#pRand').addEventListener('click', () => pick(Math.floor(Math.random() * ALL.length)));
  for (const input of $$<HTMLInputElement>('input[name=ps]')) {
    input.addEventListener('change', () => {
      S.prac.sc = input.value as Script;
      practicePad.clear();
      renderPractice();
    });
  }
  $('#tabPrac').addEventListener('click', () => {
    practicePad.clear();
    show('prac');
  });
}
