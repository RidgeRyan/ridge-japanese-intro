import { gradeName, kanjiInfo } from '../data';
import { escapeHtml, query, queryAll, SPEAKER_ICON } from '../dom';
import { strokesSvg } from '../guide';
import { paint } from '../pad';
import { layoutPages } from '../pages';
import { getSessions, recordQuiz } from '../progress';
import { isAnswered, isRight, resultsByKanji, wordOf } from '../quiz';
import { speak } from '../speech';
import { KEYS, store } from '../store';
import type { Question, Quiz, Session, Stroke } from '../types';
import { onShow, show, type View } from '../view';
import { startQuiz } from './quiz';
import { studyKanji } from './study';

/** full answers are kept for this many quizzes, in this browser */
const SAVED_QUIZZES = 8;
let shownQuiz: Quiz | null = null;

function savedQuizzes(): Quiz[] {
  return store.get<Quiz[]>(KEYS.results, []);
}

function saveQuiz(quiz: Quiz): void {
  let quizzes = savedQuizzes().filter((saved) => saved.id !== quiz.id);
  quizzes.push(quiz);
  quizzes = quizzes.sort((first, second) => first.id - second.id).slice(-SAVED_QUIZZES);
  // if storage is full, drop older quizzes until this one fits
  while (!store.set(KEYS.results, quizzes) && quizzes.length > 1) quizzes.shift();
}

/** "Quiz again" on a day that already counted must not change that day's result. */
function countsForToday(quiz: Quiz): boolean {
  return !getSessions().some((session) => !session.grade && session.id < quiz.id && sameDay(session.id, quiz.id));
}

function sameDay(firstTime: number, secondTime: number): boolean {
  return new Date(firstTime).toDateString() === new Date(secondTime).toDateString();
}

function record(quiz: Quiz, amend: boolean): void {
  const results = resultsByKanji(quiz.questions);
  const missed = [...results].filter(([, right]) => !right).map(([kanji]) => kanji);
  const session: Session = {
    id: quiz.id,
    right: results.size - missed.length,
    total: results.size,
    missed,
    grade: quiz.grade,
  };
  saveQuiz(quiz);
  recordQuiz(session, results, quiz.day, amend && countsForToday(quiz));
}

export function finishQuiz(quiz: Quiz): void {
  // marking stores the drawing checks with the answers
  quiz.questions.forEach(isRight);
  record(quiz, false);
  shownQuiz = quiz;
  show('results');
}

export function openSavedResults(id: number): void {
  const saved = savedQuizzes().find((quiz) => quiz.id === id);
  if (saved) {
    shownQuiz = saved;
    show('results');
    return;
  }
  // quizzes older than the kept answers only have their score and missed kanji
  const session = getSessions().find((candidate) => candidate.id === id);
  if (!session) return;
  shownQuiz = null;
  show('results');
  renderScore(session.right, session.total, session.grade);
  query('#resultList').innerHTML = session.missed.length
    ? `<p class="note">The answers to this older quiz are no longer kept. You missed:</p><div class="tiles">${session.missed
        .map((kanji) => `<button type="button" class="jp" data-kanji="${kanji}">${kanji}</button>`)
        .join('')}</div>`
    : '<p class="note">The answers to this older quiz are no longer kept. You got every kanji right.</p>';
  query('#resultRetry').hidden = true;
  layoutPages();
}

function renderScore(right: number, total: number, grade?: number): void {
  query('#resultScore').textContent = String(right);
  query('#resultTotal').textContent = `of ${total} kanji right` + (grade ? ` in ${gradeName(grade)}` : '');
  query('#resultMenu').textContent = grade ? 'Back to All kanji' : 'Back to main menu';
  query('#resultMenu').dataset.view = grade ? 'browse' : 'today';
}

function resultRow(question: Question, index: number): string {
  const info = kanjiInfo(question.kanji);
  const word = wordOf(question);
  const right = isRight(question);
  const answered = isAnswered(question);
  let details = '';
  if (question.kind === 'draw') {
    const looksLike = question.check?.looksLike;
    const notes = [
      ...(looksLike && !right ? [`looks more like ${looksLike}`] : []),
      ...(answered ? (question.check?.notes ?? []) : []),
    ];
    details =
      `<strong>Draw</strong> <span class="jp">${escapeHtml(word.word)}</span> ${escapeHtml(word.reading)}, ${escapeHtml(word.meaning)}` +
      (answered ? '' : '<br>Left blank') +
      (notes.length ? `<br>${escapeHtml(notes.join(', '))}` : '');
  } else {
    const correct = question.kind === 'meaning' ? info.meaning : `${word.word} is ${word.reading}`;
    const given = answered
      ? `You ${question.kind === 'meaning' ? 'picked' : 'typed'} “${escapeHtml(String(question.answer))}”`
      : 'Left blank';
    details = `<strong>${question.kind === 'meaning' ? 'Meaning' : 'Reading'}</strong> ${escapeHtml(correct)}<br>${given}`;
  }
  const drawing =
    question.kind === 'draw' && answered
      ? `<span class="mini"><canvas data-drawing="${index}" aria-label="Your drawing"></canvas></span>`
      : '';
  return (
    `<div class="result ${right ? 'right' : 'wrong'}"><button type="button" class="mini" data-kanji="${info.kanji}" aria-label="Open ${info.kanji}">${strokesSvg(info.kanji)}</button>` +
    `${drawing}<p>${details}</p><button type="button" class="say" data-say="${index}" aria-label="Play word">${SPEAKER_ICON}</button>` +
    `<div class="verdict" role="group" aria-label="Mark"><button type="button" data-mark="${index}" data-right="true" aria-pressed="${right}">Right</button>` +
    `<button type="button" data-mark="${index}" data-right="false" aria-pressed="${!right}">Wrong</button></div></div>`
  );
}

function render(): void {
  if (!shownQuiz) return;
  const results = resultsByKanji(shownQuiz.questions);
  const right = [...results.values()].filter(Boolean).length;
  renderScore(right, results.size, shownQuiz.grade);
  query('#resultList').innerHTML = shownQuiz.questions.map(resultRow).join('');
  query('#resultRetry').hidden = right === results.size;
  for (const canvas of queryAll<HTMLCanvasElement>('#resultList canvas')) {
    const size = Math.round((canvas.clientWidth || 72) * (devicePixelRatio || 1));
    canvas.width = canvas.height = size;
    paint(canvas, shownQuiz.questions[Number(canvas.dataset.drawing)].answer as Stroke[]);
  }
}

function onResultClick(event: Event): void {
  const button = (event.target as Element).closest<HTMLElement>('button');
  if (!button) return;
  if (button.dataset.kanji) {
    studyKanji(button.dataset.kanji, 'results');
  } else if (button.dataset.say && shownQuiz) {
    const question = shownQuiz.questions[Number(button.dataset.say)];
    const word = wordOf(question);
    void speak(question.kanji, { clip: word.clip, text: word.reading });
  } else if (button.dataset.mark && shownQuiz) {
    shownQuiz.questions[Number(button.dataset.mark)].overruled = button.dataset.right === 'true';
    record(shownQuiz, true);
    render();
    layoutPages();
  }
}

export function initResults(): void {
  onShow('results', render);
  query('#resultList').addEventListener('click', onResultClick);
  query('#resultMenu').addEventListener('click', (event) =>
    show((event.currentTarget as HTMLElement).dataset.view as View),
  );
  query('#resultRetry').addEventListener('click', () => {
    if (!shownQuiz) return;
    const results = resultsByKanji(shownQuiz.questions);
    startQuiz(
      [...results].filter(([, right]) => !right).map(([kanji]) => kanji),
      shownQuiz.grade,
    );
  });
}
