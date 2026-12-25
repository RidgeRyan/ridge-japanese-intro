import { allKanji, gradeName, kanjiInfo } from '../data';
import { escapeHtml, query, queryAll } from '../dom';
import { entries, entryOf, getSessions } from '../progress';
import { kanjiToQuiz, questionCount } from '../quiz';
import { dayNumber, statusOf, STREAK_TO_KNOW, todaysKanji } from '../schedule';
import { prepareAudio } from '../speech';
import { settings } from '../store';
import type { Session } from '../types';
import { getView, lastTodayView, onShow, show } from '../view';
import { liveQuiz, resumeQuiz, startQuiz } from './quiz';
import { openSavedResults } from './results';
import { studyKanji, studyLesson } from './study';

/** Tiles shown for the daily quiz, so that a long one still fits the page. */
const MAX_TILES = 20;

/** Three dots that fill up as a kanji is answered right on more days. */
export function streakDots(kanji: string): string {
  const streak = Math.min(STREAK_TO_KNOW, entryOf(kanji).streak);
  return `<span class="dots" aria-label="${streak} of ${STREAK_TO_KNOW} right days">${'<i class="on"></i>'.repeat(streak)}${'<i></i>'.repeat(STREAK_TO_KNOW - streak)}</span>`;
}

function renderLesson(): void {
  const kanjiList = todaysKanji(entries, allKanji, settings.order, dayNumber(), settings.newKanjiPerDay);
  prepareAudio(kanjiList);
  const learned = kanjiList.filter((kanji) => entryOf(kanji).learnedAt);
  query('#lessonCards').innerHTML = kanjiList
    .map((kanji) => {
      const done = learned.includes(kanji);
      return (
        `<button type="button" class="card${done ? ' done' : ''}" data-kanji="${kanji}"><span class="jp">${kanji}</span>` +
        `<b>${escapeHtml(kanjiInfo(kanji).meaning)}</b><small>${done ? '✓ Learned' : 'New'}</small></button>`
      );
    })
    .join('');
  const button = query<HTMLButtonElement>('#startLesson');
  const { newKanjiPerDay } = settings;
  const allLearned = learned.length === kanjiList.length;
  button.hidden = allLearned;
  button.textContent = learned.length ? 'Continue lesson' : 'Start lesson';
  query('#lessonNote').textContent = !kanjiList.length
    ? newKanjiPerDay
      ? 'You have learned every jōyō kanji.'
      : 'No new kanji, only reviews. You can change this in Settings.'
    : allLearned
      ? 'Done for today.' + (newKanjiPerDay ? ` ${newKanjiPerDay} new tomorrow.` : '')
      : `${learned.length} of ${kanjiList.length} learned today`;
}

function renderQuizPanel(): void {
  const { today, earlier } = kanjiToQuiz();
  const due = [...earlier.reverse(), ...today];
  // the last place goes to the number of kanji left out
  const tiles = due.length > MAX_TILES ? due.slice(1 - MAX_TILES) : due;
  const waiting = [...entries].filter(
    ([kanji, entry]) => statusOf(entry) === 'learning' && !due.includes(kanji),
  ).length;
  const more = due.length - tiles.length;
  const tilesHtml = tiles
    .map(
      (kanji) =>
        `<button type="button" data-kanji="${kanji}" aria-label="${escapeHtml(kanjiInfo(kanji).meaning)}"><span class="jp">${kanji}</span>${streakDots(kanji)}</button>`,
    )
    .join('');
  query('#recentKanji').innerHTML = (more ? `<span class="note">+${more}</span>` : '') + tilesHtml;
  const quiz = liveQuiz();
  const takenToday = getSessions().some((session) => !session.grade && dayNumber(new Date(session.id)) === dayNumber());
  const start = query<HTMLButtonElement>('#startQuiz');
  start.disabled = !due.length;
  start.textContent = quiz ? 'New quiz' : takenToday ? 'Quiz again' : 'Start quiz';
  start.classList.toggle('main', !quiz && !takenToday);
  const resume = query('#resumeQuiz');
  resume.hidden = !quiz;
  if (quiz)
    resume.textContent = `Resume ${quiz.grade ? gradeName(quiz.grade) + ' ' : ''}quiz (${quiz.index + 1} of ${quiz.questions.length})`;
  const count = questionCount(due.length, settings.kinds);
  query('#quizNote').textContent = !due.length
    ? 'Learn today’s kanji first, then quiz yourself on them.'
    : `${count} questions on ` +
      [today.length && `${today.length} new today`, earlier.length && `${earlier.length} learned earlier`]
        .filter(Boolean)
        .join(' and ') +
      (waiting ? `. ${waiting} more still need work` : '') +
      (takenToday ? '. Today’s first quiz already counted.' : '');
}

function sessionRow(session: Session): string {
  const day = new Date(session.id).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return (
    `<button type="button" class="session" data-session="${session.id}"><span>${day}${session.grade ? `<small>${gradeName(session.grade)}</small>` : ''}</span>` +
    `<span class="bar"><i style="width:${(100 * session.right) / session.total}%"></i></span>` +
    `<b>${session.right}/${session.total}</b></button>`
  );
}

function renderProgress(): void {
  let known = 0;
  let learning = 0;
  for (const entry of entries.values()) {
    const status = statusOf(entry);
    if (status === 'known') known++;
    if (status === 'learning') learning++;
  }
  const total = allKanji.length;
  query('#knownCount').textContent = known.toLocaleString();
  query('#totalCount').textContent = `of ${total.toLocaleString()} known well`;
  query('#knownBar').style.width = `${(100 * known) / total}%`;
  query('#learningBar').style.width = `${(100 * learning) / total}%`;
  const daysLeft = Math.ceil((total - known - learning) / settings.newKanjiPerDay);
  query('#progressNote').textContent =
    `${learning} still learning. ` +
    (!daysLeft
      ? 'No new kanji left.'
      : Number.isFinite(daysLeft)
        ? `${daysLeft.toLocaleString()} ${daysLeft === 1 ? 'day' : 'days'} to go at ${settings.newKanjiPerDay} a day.`
        : '');

  const sessions = getSessions().slice(-5).reverse();
  query('#recentQuizzes').innerHTML = sessions.length
    ? sessions.map(sessionRow).join('')
    : '<p class="note">Your scores will show up here.</p>';
}

export function initToday(): void {
  onShow('today', () => {
    renderLesson();
    renderQuizPanel();
    renderProgress();
  });
  query('#startLesson').addEventListener('click', studyLesson);
  query('#startQuiz').addEventListener('click', () => {
    const { today, earlier } = kanjiToQuiz();
    startQuiz([...today, ...earlier]);
  });
  query('#resumeQuiz').addEventListener('click', resumeQuiz);
  for (const list of queryAll('#lessonCards, #recentKanji')) {
    list.addEventListener('click', (event) => {
      const kanji = (event.target as Element).closest<HTMLElement>('[data-kanji]')?.dataset.kanji;
      if (!kanji) return;
      if (statusOf(entries.get(kanji)) === 'new') studyLesson(kanji);
      else studyKanji(kanji, 'today');
    });
  }
  query('#recentQuizzes').addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-session]');
    if (button) openSavedResults(Number(button.dataset.session));
  });
  query('nav [data-tab=today]').addEventListener('click', () => {
    // the tab goes back to a quiz left open; the logo always goes to the menu
    if (getView() === 'quiz') return;
    if (lastTodayView() === 'quiz' && liveQuiz()) resumeQuiz();
    else show('today');
  });
}
