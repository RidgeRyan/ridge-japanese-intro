import { kanjiInfo, loadKanji } from './data';
import { query } from './dom';
import { initBrush } from './pad';
import { initPages } from './pages';
import { loadProgress } from './progress';
import { initSpeech } from './speech';
import { initBrowse } from './ui/browse';
import { initQuiz } from './ui/quiz';
import { initResults } from './ui/results';
import { initSettings } from './ui/settings';
import { initStudy } from './ui/study';
import { initToday } from './ui/today';
import { initUpdates } from './ui/updates';
import { getView, refresh, show } from './view';

async function start(): Promise<void> {
  try {
    await loadKanji((fraction) => (query('#loadBar').style.width = `${Math.round(100 * fraction)}%`));
  } catch {
    query('#loadNote').textContent = 'The kanji could not be loaded. Check your connection and reload the page.';
    return;
  }
  query('#voiceTest').dataset.clip = kanjiInfo('本').words.find((word) => word.word === '本')?.clip;
  initSpeech();
  initBrush();
  initStudy();
  initQuiz();
  initResults();
  initBrowse();
  initSettings();
  initToday();
  initUpdates();
  initPages({
    '#todayView': '.panel',
    '#studyView': '.drawing, .identity, #studyReadings, .trick, .listening, #studyWords > article',
    '#resultsView': '.resultTop, .resultsNote, #resultList > *',
    '#settingsView': '.settingsGroup',
    '#updatesView': '.about li, .contents, .day li',
  });
  query('#home').addEventListener('click', () => show('today'));
  loadProgress();
  query('#loading').hidden = true;
  document.body.classList.remove('isLoading');
  show('today');
  // the button on Ridge's Kana Check links to #home
  addEventListener('hashchange', () => {
    if (location.hash === '#home') show('today');
  });
  // a page left open overnight moves on to the new day
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    // another tab may have saved progress meanwhile
    loadProgress();
    if (getView() === 'today') refresh();
  });
}

// the page background repeats the header's colour beside the scrollbar
const header = query('header');
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--header-height', `${header.offsetHeight}px`);
}).observe(header);
void start();
