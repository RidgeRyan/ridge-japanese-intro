import { query } from '../dom';
import { ALL_KANA, inScript } from '../kana';
import { KEYS, getSessions, missCounts, savedResultIds, store } from '../store';
import { onShow, show, state } from '../state';
import type { Kana, KanaSet, Mode, Question, QuestionType, QuizSettings, Script } from '../types';

const form = query<HTMLFormElement>('#cfg');

export function readSettings(): QuizSettings {
  const fields = new FormData(form);
  return {
    mode: fields.get('mode') as Mode,
    script: fields.get('script') as QuizSettings['script'],
    sets: fields.getAll('sets') as KanaSet[],
    length: Number(fields.get('length')),
    drawingPrompt: fields.get('drawingPrompt') as QuizSettings['drawingPrompt'],
    favorMissed: fields.has('favorMissed'),
    autoCheck: fields.has('autoCheck'),
    showAnswers: fields.has('showAnswers'),
  };
}

export function writeSettings(settings: QuizSettings | null): void {
  if (!settings) return;
  for (const input of form.querySelectorAll('input')) {
    if (input.type === 'checkbox' && input.name === 'sets') {
      input.checked = settings.sets.includes(input.value as KanaSet);
    } else if (input.type === 'checkbox' && input.name in settings) {
      input.checked = !!settings[input.name as keyof QuizSettings];
    } else if (input.type === 'radio' && input.name in settings) {
      input.checked = String(settings[input.name as keyof QuizSettings]) === input.value;
    }
  }
}

function kanaInSets(settings: QuizSettings): Kana[] {
  return ALL_KANA.filter((kana) => settings.sets.includes(kana.set));
}

const MODE_NAMES: Record<Mode, string> = { mix: 'Mixed', draw: 'Draw', listen: 'Pick', read: 'Romaji' };

function renderSetup(): void {
  const settings = readSettings();
  const kanaCount = kanaInSets(settings).length * (settings.script === 'both' ? 2 : 1);
  query<HTMLButtonElement>('#start').disabled = !kanaCount;
  query('#lAllL').textContent = `All ${kanaCount}`;
  query('#poolNote').textContent = !kanaCount
    ? 'Pick at least one kana set.'
    : !settings.length
      ? `${kanaCount} questions: every one of the ${kanaCount} kana once.`
      : `${settings.length} questions, picked from ${kanaCount} kana.`;

  const resumeButton = query<HTMLButtonElement>('#resume');
  resumeButton.hidden = !state.quiz;
  if (state.quiz) {
    resumeButton.textContent = `Resume quiz (${state.quiz.index + 1}/${state.quiz.questions.length})`;
  }

  renderHistory();
  renderMissed();
}

/** "Recent quizzes": the last six scores; ones with saved results open on click. */
function renderHistory(): void {
  const recent = getSessions().slice(-6).reverse();
  if (!recent.length) {
    query('#hist').innerHTML = '<p class="note">Your scores show up here after each quiz.</p>';
    return;
  }
  const savedIds = savedResultIds();
  const rows = recent.map((session) => {
    const marked = session.total - (session.unmarked || 0);
    const percent = marked ? Math.round((session.correct / session.total) * 100) : 0;
    const date = new Date(session.time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const content =
      `<span>${date} · ${MODE_NAMES[session.mode] || ''}</span>` +
      `<div class="bar"><i style="width:${percent}%"></i></div>` +
      `<span>${session.correct}/${session.total}${session.unmarked ? '*' : ''}</span>`;
    return savedIds.includes(session.id)
      ? `<button type="button" class="hrow" data-result-id="${session.id}" data-tip="Open results">${content}</button>`
      : `<div class="hrow">${content}</div>`;
  });
  const footnote = recent.some((session) => session.unmarked)
    ? '<p class="note">* has drawings you haven\'t marked yet</p>'
    : '';
  query('#hist').innerHTML = rows.join('') + footnote;
}

/** "Missed lately": the most-missed kana, each a shortcut to drawing practice. */
function renderMissed(): void {
  const mostMissed = Object.entries(missCounts())
    .sort((first, second) => second[1] - first[1])
    .slice(0, 12)
    .map(([kana]) => kana);
  query('#weakList').innerHTML = mostMissed.length
    ? mostMissed
        .map(
          (kana) =>
            `<button type="button" data-kana="${kana}" data-tip="Go to drawing practice" aria-label="Practise drawing ${kana}">${kana}</button>`,
        )
        .join('')
    : '<p class="note" style="font-family:inherit;letter-spacing:0">Nothing yet.</p>';
}

function shuffle<Item>(list: Item[]): Item[] {
  for (let index = list.length - 1; index > 0; index--) {
    const swapWith = Math.floor(Math.random() * (index + 1));
    [list[index], list[swapWith]] = [list[swapWith], list[index]];
  }
  return list;
}

type PoolEntry = Kana & { shown: string; script: Script };

/**
 * Pick the questions. With "every kana once" (or a retry list) each kana appears once in random order.
 * Otherwise kana are drawn from a shuffled bag, weighted towards ones missed recently when that's on.
 */
function pickQuestions(settings: QuizSettings, onlyKana?: string[]): Question[] {
  const scripts: Script[] = settings.script === 'both' ? ['hiragana', 'katakana'] : [settings.script];
  let pool: PoolEntry[] = [];
  for (const kana of kanaInSets(settings)) {
    for (const script of scripts) pool.push({ ...kana, shown: inScript(kana, script), script });
  }
  if (onlyKana) pool = pool.filter((entry) => onlyKana.includes(entry.shown));

  const missed = settings.favorMissed ? missCounts() : {};
  const everyKanaOnce = !!onlyKana || !settings.length;
  const questionCount = everyKanaOnce ? pool.length : settings.length;
  const picked: PoolEntry[] = everyKanaOnce ? shuffle(pool.slice()) : [];

  let bag: PoolEntry[] = [];
  while (picked.length < questionCount && pool.length) {
    if (!bag.length) bag = pool.slice();
    const weights = bag.map((entry) => 1 + 2 * (missed[entry.shown] || 0));
    let remaining = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
    let chosen = 0;
    while (remaining > weights[chosen]) remaining -= weights[chosen++];
    const entry = bag.splice(Math.min(chosen, bag.length - 1), 1)[0];
    // avoid the same kana twice in a row
    if (picked.length && picked[picked.length - 1].shown === entry.shown && bag.length) continue;
    picked.push(entry);
  }

  const types: QuestionType[] = ['draw', 'listen', 'read'];
  return picked.map((entry) => {
    const type = settings.mode === 'mix' ? types[Math.floor(Math.random() * types.length)] : settings.mode;
    const question: Question = {
      kana: entry.shown,
      hiragana: entry.hiragana,
      romaji: entry.romaji,
      sound: entry.sound,
      script: entry.script,
      set: entry.set,
      type,
      answer: null,
      mark: null,
    };
    if (type === 'listen') question.choices = listenChoices(entry);
    return question;
  });
}

/** Five wrong answers that sound different, mostly from the same set, plus the right one. */
function listenChoices(entry: PoolEntry): string[] {
  const others = ALL_KANA.filter(
    (kana) => kana.sound !== entry.sound && (kana.set === entry.set || Math.random() < 0.3),
  );
  const wrong: Kana[] = [];
  while (wrong.length < 5 && others.length) {
    const candidate = others.splice(Math.floor(Math.random() * others.length), 1)[0];
    if (!wrong.some((kana) => kana.sound === candidate.sound)) wrong.push(candidate);
  }
  return shuffle([entry, ...wrong].map((kana) => inScript(kana, entry.script)));
}

export function startQuiz(settings: QuizSettings, onlyKana?: string[]): void {
  state.settings = settings;
  state.quiz = { questions: pickQuestions(settings, onlyKana), index: 0, mode: settings.mode };
  state.results = null;
  show('quiz');
}

export function initSetup(): void {
  onShow('setup', renderSetup);
  writeSettings(store.get<QuizSettings | null>(KEYS.settings, null));
  form.addEventListener('change', () => {
    store.set(KEYS.settings, readSettings());
    renderSetup();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    startQuiz(readSettings());
  });
  query('#resume').addEventListener('click', () => {
    if (state.quiz) show('quiz');
  });
}
