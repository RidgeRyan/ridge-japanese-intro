import { $ } from '../dom';
import { ALL, conv } from '../kana';
import { getSessions, missCounts, resultIds, store } from '../store';
import { S, onShow, show } from '../state';
import type { Cfg, Item, Kana, KanaSet, Mode, QuestionType, Script } from '../types';

const form = $<HTMLFormElement>('#cfg');

export function readCfg(): Cfg {
  const f = new FormData(form);
  return {
    mode: f.get('mode') as Mode,
    script: f.get('script') as Cfg['script'],
    sets: f.getAll('set') as KanaSet[],
    len: Number(f.get('len')),
    dp: f.get('dp') as Cfg['dp'],
    weak: !!f.get('weak'),
    auto: !!f.get('auto'),
    instant: !!f.get('instant'),
  };
}

export function writeCfg(c: Cfg | null): void {
  if (!c) return;
  for (const input of form.querySelectorAll('input')) {
    if (input.name === 'set') input.checked = c.sets.includes(input.value as KanaSet);
    else if (input.name === 'weak') input.checked = c.weak;
    else if (input.name === 'auto') input.checked = c.auto !== false;
    else if (input.name === 'instant') input.checked = !!c.instant;
    else if (input.type === 'radio' && input.name in c) {
      input.checked = String(c[input.name as keyof Cfg]) === input.value;
    }
  }
}

const poolOf = (c: Cfg): Kana[] => ALL.filter((x) => c.sets.includes(x.set));

const MODE_NAMES: Record<Mode, string> = { mix: 'Mixed', draw: 'Draw', listen: 'Pick', read: 'Romaji' };

function renderSetup(): void {
  const c = readCfg();
  const n = poolOf(c).length * (c.script === 'b' ? 2 : 1);
  $<HTMLButtonElement>('#start').disabled = !n;
  $('#lAllL').textContent = `All ${n}`;
  $('#poolNote').textContent = !n
    ? 'Pick at least one kana set.'
    : !c.len
      ? `${n} questions: every one of the ${n} kana once.`
      : `${c.len} questions, picked from ${n} kana.`;

  const resume = $<HTMLButtonElement>('#resume');
  resume.hidden = !S.quiz;
  if (S.quiz) resume.textContent = `Resume quiz (${S.quiz.i + 1}/${S.quiz.items.length})`;

  renderHistory();
  renderMissed();
}

/** "Recent quizzes": the last six scores; ones with saved results open on click. */
function renderHistory(): void {
  const recent = getSessions().slice(-6).reverse();
  if (!recent.length) {
    $('#hist').innerHTML = '<p class="note">Your scores show up here after each quiz.</p>';
    return;
  }
  const saved = resultIds();
  const rows = recent.map((s) => {
    const marked = s.n - (s.pending || 0);
    const pct = marked ? Math.round((s.ok / s.n) * 100) : 0;
    const date = new Date(s.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const inner =
      `<span>${date} · ${MODE_NAMES[s.mode] || ''}</span>` +
      `<div class="bar"><i style="width:${pct}%"></i></div>` +
      `<span>${s.ok}/${s.n}${s.pending ? '*' : ''}</span>`;
    return saved.includes(s.id)
      ? `<button type="button" class="hrow" data-rid="${s.id}" data-tip="Open results">${inner}</button>`
      : `<div class="hrow">${inner}</div>`;
  });
  const footnote = recent.some((s) => s.pending) ? '<p class="note">* has drawings you haven\'t marked yet</p>' : '';
  $('#hist').innerHTML = rows.join('') + footnote;
}

/** "Missed lately": the most-missed kana, each a shortcut to drawing practice. */
function renderMissed(): void {
  const counts = missCounts();
  const top = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([k]) => k);
  $('#weakList').innerHTML = top.length
    ? top
        .map(
          (k) =>
            `<button type="button" data-k="${k}" data-tip="Go to drawing practice" aria-label="Practise drawing ${k}">${k}</button>`,
        )
        .join('')
    : '<p class="note" style="font-family:inherit;letter-spacing:0">Nothing yet.</p>';
}

const shuffle = <T>(a: T[]): T[] => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

type PoolEntry = Kana & { k: string; sc: Script };

/**
 * Pick the questions. With "every kana once" (or a retry list) each kana appears once in random order.
 * Otherwise kana are drawn from a shuffled bag, weighted towards ones missed recently when that's on.
 */
function pickItems(c: Cfg, only?: string[]): Item[] {
  const scripts: Script[] = c.script === 'b' ? ['h', 'k'] : [c.script];
  let pool: PoolEntry[] = [];
  for (const x of poolOf(c)) for (const sc of scripts) pool.push({ ...x, k: conv(x, sc), sc });
  if (only) pool = pool.filter((x) => only.includes(x.k));

  const missed = c.weak ? missCounts() : {};
  const everyOnce = !!only || !c.len;
  const n = everyOnce ? pool.length : c.len;
  const picked: PoolEntry[] = everyOnce ? shuffle(pool.slice()) : [];

  let bag: PoolEntry[] = [];
  while (picked.length < n && pool.length) {
    if (!bag.length) bag = pool.slice();
    const weights = bag.map((x) => 1 + 2 * (missed[x.k] || 0));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    let i = 0;
    while (r > weights[i]) r -= weights[i++];
    const it = bag.splice(Math.min(i, bag.length - 1), 1)[0];
    // avoid the same kana twice in a row
    if (picked.length && picked[picked.length - 1].k === it.k && bag.length) continue;
    picked.push(it);
  }

  const types: QuestionType[] = ['draw', 'listen', 'read'];
  return picked.map((x) => {
    const type = c.mode === 'mix' ? types[Math.floor(Math.random() * 3)] : c.mode;
    const it: Item = { k: x.k, h: x.h, r: x.r, snd: x.snd, sc: x.sc, set: x.set, type, ans: null, mark: null };
    if (type === 'listen') it.choices = listenChoices(x);
    return it;
  });
}

/** Five wrong answers that sound different, mostly from the same set, plus the right one. */
function listenChoices(x: PoolEntry): string[] {
  const others = ALL.filter((y) => y.snd !== x.snd && (y.set === x.set || Math.random() < 0.3));
  const wrong: Kana[] = [];
  while (wrong.length < 5 && others.length) {
    const y = others.splice(Math.floor(Math.random() * others.length), 1)[0];
    if (!wrong.some((z) => z.snd === y.snd)) wrong.push(y);
  }
  return shuffle([x, ...wrong].map((y) => conv(y, x.sc)));
}

export function startQuiz(c: Cfg, only?: string[]): void {
  S.cfg = c;
  S.quiz = { items: pickItems(c, only), i: 0, mode: c.mode };
  S.res = null;
  show('quiz');
}

export function initSetup(): void {
  onShow('setup', renderSetup);
  form.addEventListener('change', () => {
    store.set('kq.cfg', readCfg());
    renderSetup();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    startQuiz(readCfg());
  });
  $('#resume').addEventListener('click', () => {
    if (S.quiz) show('quiz');
  });
}
