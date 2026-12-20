import { autoCheck, gradeItem, strokesOf } from '../check';
import { $, $$, esc } from '../dom';
import { ambiguous } from '../kana';
import { createPad } from '../pad';
import { S, onShow, show } from '../state';
import { autoSpeak, isSilent, speak } from '../speech';
import type { Item, Quiz } from '../types';
import { finish } from './results';

const quizPad = createPad($<HTMLCanvasElement>('#qPad'), (strokes) => {
  const it = currentItem();
  if (it?.type === 'draw') it.ans = strokes.map((s) => s.slice());
});

/** Quit needs a second tap, so one stray click doesn't end the quiz. */
let quitArmed = false;

const quiz = (): Quiz => S.quiz!;
const currentItem = (): Item | undefined => S.quiz?.items[S.quiz.i];
const showingAnswers = (): boolean => !!S.cfg?.instant;

function renderQuestion(): void {
  const q = quiz(),
    it = q.items[q.i],
    n = q.items.length;
  $('#qCount').textContent = `${q.i + 1} / ${n}`;
  $('#qBar').style.width = `${(q.i / n) * 100}%`;
  const scriptName = it.sc === 'k' ? 'katakana' : 'hiragana';

  for (const id of ['#aDraw', '#aListen', '#aRead']) $(id).classList.add('hide');
  $('#qKana').textContent = '';
  $('#qRom').textContent = '';
  $('#qPlay').classList.remove('hide');

  if (it.type === 'draw') {
    $('#qAsk').textContent = `Write this in ${scriptName}`;
    if (S.cfg?.dp === 'rom' || isSilent() || ambiguous(it)) $('#qRom').textContent = it.r;
    $('#aDraw').classList.remove('hide');
    quizPad.set(strokesOf(it).map((s) => s.slice()));
    $('#qKeys').textContent = 'Enter for next, Ctrl+Z to undo, R to replay';
    autoSpeak(it.h);
  } else if (it.type === 'listen') {
    $('#qAsk').textContent = `Which ${scriptName} did you hear?`;
    if (isSilent()) $('#qRom').textContent = it.r;
    const box = $('#aListen');
    box.classList.remove('hide');
    box.innerHTML = (it.choices || [])
      .map(
        (c, i) =>
          `<button type="button" data-c="${c}" aria-pressed="${it.ans === c}"><small>${i + 1}</small>${c}</button>`,
      )
      .join('');
    $('#qKeys').textContent = 'Keys 1 to 6 to choose, Enter for next, R to replay';
    autoSpeak(it.h);
  } else {
    $('#qAsk').textContent = 'Type the romaji';
    $('#qPlay').classList.add('hide');
    $('#qKana').textContent = it.k;
    $('#aRead').classList.remove('hide');
    const input = $<HTMLInputElement>('#qIn');
    input.value = typeof it.ans === 'string' ? it.ans : '';
    setTimeout(() => input.focus(), 30);
    $('#qKeys').textContent = 'Enter for next';
  }

  const isLast = q.i === n - 1;
  $('#next').textContent = showingAnswers() && !it.revealed ? 'Check' : isLast ? 'Finish' : 'Next';
  $('#qFb').textContent = showingAnswers() ? '' : 'Answers stay hidden until the end.';
  $('#retry').classList.add('hide');
  if (showingAnswers() && it.revealed) showFeedback(it);
  quitArmed = false;
  $('#quit').textContent = 'Quit';
}

function choose(c: string): void {
  const it = currentItem();
  if (!it || it.revealed) return;
  it.ans = c;
  for (const b of $$('#aListen button')) b.setAttribute('aria-pressed', String(b.dataset.c === c));
}

/** With "Show answers as I go": say right or wrong straight after each question. */
function showFeedback(it: Item): void {
  const v = gradeItem(it);
  const answer = `<span class="jp" style="font-size:26px;color:var(--ink);vertical-align:middle">${it.k}</span> ${it.r}`;
  let html =
    v === true
      ? `<b class="fbok">Right</b> · ${answer}`
      : v === false
        ? `<b class="fbno">Wrong</b> · the answer is ${answer}`
        : `Compare with ${answer}`;
  if (it.type === 'draw' && it.auto && !it.auto.ok && it.auto.looks) {
    html += ` · yours looks more like <span class="jp" style="font-size:20px;color:var(--ink)">${esc(it.auto.looks)}</span>`;
  }
  if (it.first && v === true) html += ' · on a retry, so the first answer still counts';
  $('#qFb').innerHTML = html;
  $('#retry').classList.toggle('hide', v !== false);
  if (it.type === 'listen') {
    for (const b of $$('#aListen button')) {
      b.classList.toggle('isok', b.dataset.c === it.k);
      b.classList.toggle('isno', b.dataset.c === it.ans && it.ans !== it.k);
    }
  }
}

function next(): void {
  const q = quiz(),
    it = q.items[q.i];
  if (showingAnswers() && !it.revealed) {
    if (it.type === 'draw' && S.cfg?.auto !== false && strokesOf(it).length) it.auto = autoCheck(strokesOf(it), it.k);
    it.revealed = true;
    showFeedback(it);
    autoSpeak(it.h);
    $('#next').textContent = q.i === q.items.length - 1 ? 'Finish' : 'Next';
    return;
  }
  if (q.i < q.items.length - 1) {
    q.i++;
    show('quiz');
  } else finish();
}

/** Try a wrong answer again. The first answer is kept and is the one that counts. */
function retry(): void {
  const it = currentItem();
  if (!it?.revealed) return;
  if (!it.first) it.first = { ans: it.ans, auto: it.auto };
  it.ans = null;
  it.auto = null;
  it.revealed = false;
  it.tries = (it.tries || 1) + 1;
  show('quiz');
}

export function initQuiz(): void {
  onShow('quiz', renderQuestion);
  $('#qPlay').addEventListener('click', () => speak(currentItem()!.h));
  $('#undo').addEventListener('click', () => quizPad.undo());
  $('#clr').addEventListener('click', () => quizPad.clear());
  $('#aListen').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (b?.dataset.c) choose(b.dataset.c);
  });
  $('#qIn').addEventListener('input', (e) => {
    const it = currentItem()!,
      input = e.target as HTMLInputElement;
    if (it.revealed) input.value = typeof it.ans === 'string' ? it.ans : '';
    else it.ans = input.value;
  });
  $('#next').addEventListener('click', next);
  $('#retry').addEventListener('click', retry);
  $('#quit').addEventListener('click', () => {
    if (!quitArmed) {
      quitArmed = true;
      $('#quit').textContent = 'Tap again to quit';
      return;
    }
    S.quiz = null;
    show('setup');
  });

  addEventListener('keydown', (e) => {
    if (S.view !== 'quiz') return;
    const it = currentItem()!;
    if (e.key === 'Enter') {
      e.preventDefault();
      next();
      return;
    }
    if (it.type === 'read') return; // typing goes into the box
    if ((e.ctrlKey || e.metaKey) && e.key === 'z' && it.type === 'draw') {
      e.preventDefault();
      quizPad.undo();
      return;
    }
    if (e.key === 'r' || e.key === 'R') {
      speak(it.h);
      return;
    }
    if (it.type === 'listen' && /^[1-6]$/.test(e.key)) {
      const c = it.choices?.[+e.key - 1];
      if (c) choose(c);
    }
  });
}
