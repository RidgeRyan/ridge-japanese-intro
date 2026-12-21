/*
 * Ridge's Kana Check
 * A single-page app for practising kana: listening and drawing quizzes plus drawing practice.
 * Build with `npm run build`, which bundles this into ./index.html.
 */
import { query } from './dom';
import { initBrush } from './pad';
import { initSpeech } from './speech';
import { show, state } from './state';
import { initPractice, practiseKana } from './ui/practice';
import { initQuiz } from './ui/quiz';
import { initResults } from './ui/results';
import { initSetup } from './ui/setup';

initSpeech();
initBrush();
initSetup();
initQuiz();
initResults();
initPractice();

// header and tabs
query('#home').addEventListener('click', () => show('setup'));
query('#tabQuiz').addEventListener('click', () => show(state.quiz ? 'quiz' : 'setup'));
query('#tabLog').addEventListener('click', () => show('updates'));

// "Missed lately" kana open drawing practice
query('#weakList').addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLElement>('[data-kana]');
  if (button?.dataset.kana) practiseKana(button.dataset.kana);
});

// the fixed-height layouts need the header's height
const header = query('header');
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--header-height', header.offsetHeight + 'px');
}).observe(header);

show('setup');
