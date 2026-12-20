/*
 * Ridge's Kana Check
 * A single-page app for practising kana: listening and drawing quizzes plus drawing practice.
 * Build with `npm run build`, which bundles this into ./index.html.
 */
import { $ } from './dom';
import { initBrush } from './pad';
import { initSpeech } from './speech';
import { S, show } from './state';
import { store } from './store';
import type { Cfg } from './types';
import { initPractice, practise } from './ui/practice';
import { initQuiz } from './ui/quiz';
import { initResults } from './ui/results';
import { initSetup, writeCfg } from './ui/setup';

initSpeech();
initBrush();
initSetup();
initQuiz();
initResults();
initPractice();

// header and tabs
$('#home').addEventListener('click', () => show('setup'));
$('#tabQuiz').addEventListener('click', () => show(S.quiz ? 'quiz' : 'setup'));
$('#tabLog').addEventListener('click', () => show('log'));

// "Missed lately" kana open drawing practice
$('#weakList').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-k]');
  if (b?.dataset.k) practise(b.dataset.k);
});

// the fixed-height layouts need the header's height
const header = $('header');
new ResizeObserver(() => document.documentElement.style.setProperty('--hh', header.offsetHeight + 'px')).observe(
  header,
);

writeCfg(store.get<Cfg | null>('kq.cfg', null));
show('setup');
