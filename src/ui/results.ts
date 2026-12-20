import { autoCheck, gradeItem, strokesOf } from '../check';
import { $, $$, SPEAKER_ICON, esc } from '../dom';
import { ALT } from '../kana';
import { paint } from '../pad';
import { loadResults, putSession, saveResults } from '../store';
import { S, onShow, show } from '../state';
import { speak } from '../speech';
import type { Item } from '../types';
import { readCfg, startQuiz } from './setup';

/** End the quiz: restore first answers of retried questions, auto-check drawings, save and show results. */
export function finish(): void {
  const q = S.quiz!;
  for (const it of q.items) {
    if (!it.first) continue;
    it.retry = { n: it.tries || 2, ok: gradeItem(it) === true };
    it.ans = it.first.ans;
    it.auto = it.first.auto;
    delete it.first;
  }
  if (S.cfg?.auto !== false) {
    for (const it of q.items) if (it.type === 'draw' && strokesOf(it).length) it.auto = autoCheck(strokesOf(it), it.k);
  }
  S.res = { items: q.items, id: Date.now(), mode: S.cfg?.mode ?? q.mode };
  S.quiz = null;
  record();
  show('res');
}

/** Save the score summary and the full results. */
function record(): void {
  const r = S.res!,
    grades = r.items.map(gradeItem);
  putSession({
    id: r.id,
    t: r.id,
    mode: r.mode,
    n: grades.length,
    ok: grades.filter((g) => g === true).length,
    pending: grades.filter((g) => g == null).length,
    miss: r.items.filter((_, i) => grades[i] === false).map((it) => it.k),
  });
  saveResults(r, S.cfg);
}

function autoCheckLine(it: Item): string {
  const a = it.auto;
  if (!a || !strokesOf(it).length) return '';
  let t = a.ok
    ? 'Auto check: matches'
    : a.looks
      ? `Auto check: looks more like <span class="jp" style="font-size:18px;color:var(--ink)">${esc(a.looks)}</span>`
      : 'Auto check: not close enough';
  if (a.notes?.length) t += ' (' + a.notes.join(', ') + ')';
  if (it.mark != null && it.mark !== a.ok) t += ' · you overruled it';
  return '<br>' + t;
}

function itemRow(it: Item, i: number, v: boolean | null): string {
  const cls = v === true ? 'y' : v === false ? 'n' : '';
  const sym = v === true ? '○' : v === false ? '×' : '?';
  const drawn = strokesOf(it).length > 0;
  let body: string;
  if (it.type === 'draw') {
    body =
      `<div class="pair"><div class="mini gd"><canvas data-i="${i}"></canvas></div>` +
      `<div class="mini gd jp"><span class="g${it.k.length > 1 ? ' combo' : ''}">${it.k}</span></div></div>` +
      `<div class="d"><strong>${it.r}</strong> · Drawn${drawn ? '' : ' · left blank'}${autoCheckLine(it)}`;
  } else if (it.type === 'listen') {
    body =
      `<span class="k jp">${it.k}</span><div class="d"><strong>${it.r}</strong> · Heard` +
      `<br>You picked <span class="jp" style="font-size:20px;color:var(--ink)">${typeof it.ans === 'string' ? esc(it.ans) : 'nothing'}</span>`;
  } else {
    const typed = esc(String(it.ans || '').trim());
    const alt = ALT[it.r] ? ' (' + ALT[it.r].join(', ') + ')' : '';
    body = `<span class="k jp">${it.k}</span><div class="d"><strong>${it.r}</strong>${alt} · Read<br>You typed <strong>${typed || 'nothing'}</strong>`;
  }
  if (it.retry) {
    body += `<br><small class="rt">${it.retry.ok ? `Right on try ${it.retry.n}` : `Still wrong after ${it.retry.n} tries`}</small>`;
  }
  body += '</div>';
  const markButtons =
    it.type === 'draw' && drawn
      ? `<div class="mark"><button type="button" class="yes" data-m="${i}" data-v="1" aria-pressed="${it.mark === true}">Right</button>` +
        `<button type="button" class="no" data-m="${i}" data-v="0" aria-pressed="${it.mark === false}">Wrong</button></div>`
      : '';
  const label = v === true ? 'right' : v === false ? 'wrong' : 'not marked';
  return (
    `<div class="r ${cls}"><span class="ok" aria-label="${label}">${sym}</span>` +
    `<div class="what">${body}${markButtons}</div>` +
    `<button class="say" type="button" data-say="${it.h}" aria-label="Play ${it.r}">${SPEAKER_ICON}</button></div>`
  );
}

function renderResults(): void {
  const r = S.res!,
    grades = r.items.map(gradeItem);
  const right = grades.filter((g) => g === true).length;
  const unmarked = grades.filter((g) => g == null).length;
  $('#rScore').textContent = String(right);
  $('#rOf').textContent = `out of ${grades.length}`;
  $('#rPend').textContent = unmarked
    ? `Compare your drawings with the correct kana and mark ${unmarked} more to finish your score.`
    : r.items.some((it) => it.auto)
      ? 'Drawings were checked automatically against stroke shape, direction and order. Tap Right or Wrong to overrule the check, and tap it again to undo.'
      : '';
  $('#rList').innerHTML = r.items.map((it, i) => itemRow(it, i, grades[i])).join('');
  // draw the thumbnails once they have a size
  requestAnimationFrame(() => {
    for (const cv of $$<HTMLCanvasElement>('#rList canvas[data-i]')) {
      const b = cv.getBoundingClientRect(),
        dpr = devicePixelRatio || 1;
      cv.width = b.width * dpr;
      cv.height = b.height * dpr;
      paint(cv, strokesOf(r.items[Number(cv.dataset.i)]));
    }
  });
  $<HTMLButtonElement>('#again').disabled = !grades.some((g) => g === false);
}

export function initResults(): void {
  onShow('res', renderResults);

  $('#rList').addEventListener('click', (e) => {
    const target = e.target as Element;
    const say = target.closest<HTMLElement>('[data-say]');
    if (say) {
      speak(say.dataset.say!);
      return;
    }
    const markButton = target.closest<HTMLElement>('[data-m]');
    if (!markButton) return;
    // Right/Wrong overrule the auto check; tapping the same one again clears it
    const it = S.res!.items[Number(markButton.dataset.m)],
      v = markButton.dataset.v === '1';
    it.mark = it.mark === v ? null : v;
    const y = scrollY;
    record();
    renderResults();
    scrollTo(0, y);
  });

  $('#newq').addEventListener('click', () => {
    S.res = null;
    show('setup');
  });

  $('#again').addEventListener('click', () => {
    const r = S.res!,
      grades = r.items.map(gradeItem);
    const missed = [...new Set(r.items.filter((_, i) => grades[i] === false).map((it) => it.k))];
    startQuiz({ ...(S.cfg || readCfg()), script: 'b', sets: ['basic', 'dak', 'combo'] }, missed);
  });

  // reopen saved results from "Recent quizzes"
  $('#hist').addEventListener('click', (e) => {
    const row = (e.target as Element).closest<HTMLElement>('[data-rid]');
    if (!row) return;
    const id = Number(row.dataset.rid),
      saved = loadResults(id);
    if (!saved) return;
    S.res = { items: saved.items, id, mode: saved.mode };
    if (saved.cfg && !S.quiz) S.cfg = saved.cfg;
    show('res');
  });
}
