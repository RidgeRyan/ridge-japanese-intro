import { checkDrawing, isCorrect, strokesOf } from '../check';
import { SPEAKER_ICON, escapeHtml, query, queryAll } from '../dom';
import { ALTERNATIVE_ROMAJI } from '../kana';
import { paint } from '../pad';
import { clearPages, layoutPages } from '../pages';
import { loadResults, saveResults, saveSession } from '../store';
import { onShow, show, state } from '../state';
import { speak } from '../speech';
import type { Question } from '../types';
import { readSettings, startQuiz } from './setup';

/** End the quiz: restore first answers of retried questions, check drawings, save and show results. */
export function finishQuiz(): void {
  const quiz = state.quiz!;
  for (const question of quiz.questions) {
    if (!question.firstTry) continue;
    question.retry = { attempts: question.attempts || 2, passed: isCorrect(question) === true };
    question.answer = question.firstTry.answer;
    question.check = question.firstTry.check;
    delete question.firstTry;
  }
  if (state.settings?.autoCheck !== false) {
    for (const question of quiz.questions) {
      const strokes = strokesOf(question);
      if (question.type === 'draw' && strokes.length) question.check = checkDrawing(strokes, question.kana);
    }
  }
  state.results = { questions: quiz.questions, id: Date.now(), mode: state.settings?.mode ?? quiz.mode };
  state.quiz = null;
  record();
  show('results');
}

/** Save the score summary and the full results. */
function record(): void {
  const results = state.results!;
  const grades = results.questions.map(isCorrect);
  saveSession({
    id: results.id,
    time: results.id,
    mode: results.mode,
    total: grades.length,
    correct: grades.filter((grade) => grade === true).length,
    unmarked: grades.filter((grade) => grade == null).length,
    missed: results.questions.filter((_question, index) => grades[index] === false).map((question) => question.kana),
  });
  saveResults(results, state.settings);
}

function checkSummary(question: Question): string {
  const check = question.check;
  if (!check || !strokesOf(question).length) return '';
  let summary = check.passed
    ? 'Auto check: matches'
    : check.looksLike
      ? `Auto check: looks more like <span class="jp" style="font-size:18px;color:var(--ink)">${escapeHtml(check.looksLike)}</span>`
      : 'Auto check: not close enough';
  if (check.notes?.length) summary += ' (' + check.notes.join(', ') + ')';
  if (question.mark != null && question.mark !== check.passed) summary += ' · you overruled it';
  return '<br>' + summary;
}

function questionRow(question: Question, index: number, correct: boolean | null): string {
  const rowClass = correct === true ? 'y' : correct === false ? 'n' : '';
  const symbol = correct === true ? '○' : correct === false ? '×' : '?';
  const drawn = strokesOf(question).length > 0;
  let details: string;
  if (question.type === 'draw') {
    details =
      `<div class="pair"><div class="mini gd"><canvas data-index="${index}"></canvas></div>` +
      `<div class="mini gd jp"><span class="g${question.kana.length > 1 ? ' combo' : ''}">${question.kana}</span></div></div>` +
      `<div class="d"><strong>${question.romaji}</strong> · Drawn${drawn ? '' : ' · left blank'}${checkSummary(question)}`;
  } else if (question.type === 'listen') {
    const picked = typeof question.answer === 'string' ? escapeHtml(question.answer) : 'nothing';
    details =
      `<span class="k jp">${question.kana}</span><div class="d"><strong>${question.romaji}</strong> · Heard` +
      `<br>You picked <span class="jp" style="font-size:20px;color:var(--ink)">${picked}</span>`;
  } else {
    const typed = escapeHtml(String(question.answer || '').trim());
    const alternatives = ALTERNATIVE_ROMAJI[question.romaji];
    const alsoAccepted = alternatives ? ' (' + alternatives.join(', ') + ')' : '';
    details =
      `<span class="k jp">${question.kana}</span><div class="d"><strong>${question.romaji}</strong>${alsoAccepted} · Read` +
      `<br>You typed <strong>${typed || 'nothing'}</strong>`;
  }
  if (question.retry) {
    const retryNote = question.retry.passed
      ? `Right on try ${question.retry.attempts}`
      : `Still wrong after ${question.retry.attempts} tries`;
    details += `<br><small class="rt">${retryNote}</small>`;
  }
  details += '</div>';
  const markButtons =
    question.type === 'draw' && drawn
      ? `<div class="mark"><button type="button" class="yes" data-mark-index="${index}" data-mark="right" aria-pressed="${question.mark === true}">Right</button>` +
        `<button type="button" class="no" data-mark-index="${index}" data-mark="wrong" aria-pressed="${question.mark === false}">Wrong</button></div>`
      : '';
  const label = correct === true ? 'right' : correct === false ? 'wrong' : 'not marked';
  return (
    `<div class="r ${rowClass}"><span class="ok" aria-label="${label}">${symbol}</span>` +
    `<div class="what">${details}${markButtons}</div>` +
    `<button class="say" type="button" data-say="${question.hiragana}" aria-label="Play ${question.romaji}">${SPEAKER_ICON}</button></div>`
  );
}

function renderResults(): void {
  const results = state.results!;
  const grades = results.questions.map(isCorrect);
  const correctCount = grades.filter((grade) => grade === true).length;
  const unmarkedCount = grades.filter((grade) => grade == null).length;
  query('#rScore').textContent = String(correctCount);
  query('#rOf').textContent = `out of ${grades.length}`;
  query('#rPend').textContent = unmarkedCount
    ? `Compare your drawings with the correct kana and mark ${unmarkedCount} more to finish your score.`
    : results.questions.some((question) => question.check)
      ? 'Drawings were checked automatically against stroke shape, direction and order. Tap Right or Wrong to overrule the check, and tap it again to undo.'
      : '';
  query('#rList').innerHTML = results.questions
    .map((question, index) => questionRow(question, index, grades[index]))
    .join('');
  // the thumbnails need their size, which they only have until the list is split into pages
  clearPages();
  for (const canvas of queryAll<HTMLCanvasElement>('#rList canvas[data-index]')) {
    const box = canvas.getBoundingClientRect();
    const pixelRatio = devicePixelRatio || 1;
    canvas.width = box.width * pixelRatio;
    canvas.height = box.height * pixelRatio;
    paint(canvas, strokesOf(results.questions[Number(canvas.dataset.index)]));
  }
  query<HTMLButtonElement>('#again').disabled = !grades.some((grade) => grade === false);
}

export function initResults(): void {
  onShow('results', renderResults);

  query('#rList').addEventListener('click', (event) => {
    const target = event.target as Element;
    const sayButton = target.closest<HTMLElement>('[data-say]');
    if (sayButton) {
      speak(sayButton.dataset.say!);
      return;
    }
    const markButton = target.closest<HTMLElement>('[data-mark-index]');
    if (!markButton) return;
    // Right/Wrong overrule the automatic check; tapping the same one again clears it
    const question = state.results!.questions[Number(markButton.dataset.markIndex)];
    const markedRight = markButton.dataset.mark === 'right';
    question.mark = question.mark === markedRight ? null : markedRight;
    const scrollPosition = scrollY;
    record();
    renderResults();
    layoutPages();
    scrollTo(0, scrollPosition);
  });

  query('#newq').addEventListener('click', () => {
    state.results = null;
    show('setup');
  });

  query('#again').addEventListener('click', () => {
    const results = state.results!;
    const grades = results.questions.map(isCorrect);
    const missed = [
      ...new Set(
        results.questions.filter((_question, index) => grades[index] === false).map((question) => question.kana),
      ),
    ];
    startQuiz({ ...(state.settings || readSettings()), script: 'both', sets: ['basic', 'dakuten', 'combo'] }, missed);
  });

  // reopen saved results from "Recent quizzes"
  query('#hist').addEventListener('click', (event) => {
    const row = (event.target as Element).closest<HTMLElement>('[data-result-id]');
    if (!row) return;
    const id = Number(row.dataset.resultId);
    const saved = loadResults(id);
    if (!saved) return;
    state.results = { questions: saved.questions, id, mode: saved.mode };
    if (saved.settings && !state.quiz) state.settings = saved.settings;
    show('results');
  });
}
