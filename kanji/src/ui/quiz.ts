import { escapeHtml, query, queryAll } from '../dom';
import { kanjiInfo } from '../data';
import { createPad } from '../pad';
import { buildQuiz, isAnswered, isRight, markAnswer, wordOf } from '../quiz';
import { dayNumber } from '../schedule';
import { prepareAudio, speak } from '../speech';
import { KEYS, settings, store } from '../store';
import type { Question, Quiz, Stroke } from '../types';
import { getView, onShow, show } from '../view';
import { finishQuiz } from './results';

const quizPad = createPad(query<HTMLCanvasElement>('#quizPad'), (strokes) => {
  const question = currentQuestion();
  if (question?.kind !== 'draw' || question.revealed) return;
  question.answer = strokes.map((stroke) => stroke.slice());
  delete question.check;
  saveLiveQuiz();
});

let quiz: Quiz | null = store.get<Quiz | null>(KEYS.liveQuiz, null);
/** Quit needs a second tap, so one stray click doesn't end the quiz. */
let quitArmed = false;

export function liveQuiz(): Quiz | null {
  return quiz;
}

function saveLiveQuiz(): void {
  if (quiz) store.set(KEYS.liveQuiz, quiz);
  else store.remove(KEYS.liveQuiz);
}

export function startQuiz(kanjiList: string[], grade?: number): void {
  if (!kanjiList.length) return;
  quiz = buildQuiz(kanjiList, settings.kinds, dayNumber(), grade);
  saveLiveQuiz();
  resumeQuiz();
}

export function resumeQuiz(): void {
  if (!quiz) return;
  prepareAudio(quiz.questions.map((question) => question.kanji));
  show('quiz');
  // let go of the button that opened the quiz, so Enter means "next" straight away
  (document.activeElement as HTMLElement | null)?.blur();
  autoPlay();
}

function currentQuestion(): Question | undefined {
  return quiz?.questions[quiz.index];
}

/** The sound would give away a reading question, so it only plays once the answer shows. */
function maySpeak(question: Question): boolean {
  return question.kind === 'draw' || !!question.revealed;
}

function play(): void {
  const question = currentQuestion();
  if (!question || !maySpeak(question)) return;
  const word = question.kind === 'meaning' ? kanjiInfo(question.kanji).words[0] : wordOf(question);
  void speak(question.kanji, { clip: word.clip, text: word.reading });
}

function autoPlay(): void {
  if (settings.quizAutoPlay) play();
}

function renderPrompt(question: Question): void {
  const word = wordOf(question);
  const prompt = query('#quizWord');
  if (question.kind === 'draw') {
    query('#quizAsk').textContent = 'Write the missing kanji';
    const blanked = [...word.word]
      .map((character) => (character === question.kanji ? '<span class="blank"></span>' : escapeHtml(character)))
      .join('');
    prompt.innerHTML = `<span class="kana" lang="ja">${escapeHtml(word.reading)}</span><span class="jp" lang="ja">${blanked}</span><span class="gloss">${escapeHtml(word.meaning)}</span>`;
    // the kanji's own meaning helps when the word means something else
    const meaning = kanjiInfo(question.kanji).meaning.toLowerCase();
    if (!meaning.split(', ').some((part) => word.meaning.toLowerCase().includes(part))) {
      prompt.innerHTML += `<span class="hint">The kanji means “${escapeHtml(kanjiInfo(question.kanji).meaning)}”</span>`;
    }
  } else if (question.kind === 'meaning') {
    query('#quizAsk').textContent = 'What does this mean?';
    prompt.innerHTML = `<span class="jp single" lang="ja">${question.kanji}</span>`;
  } else {
    query('#quizAsk').textContent = 'How is this read?';
    prompt.innerHTML = `<span class="jp" lang="ja">${escapeHtml(word.word)}</span><span class="gloss">${escapeHtml(word.meaning)}</span>`;
  }
  query('#quizPlay').hidden = !maySpeak(question);
}

function renderAnswer(question: Question): void {
  query('#answerDraw').hidden = question.kind !== 'draw';
  query('#answerMeaning').hidden = question.kind !== 'meaning';
  query('#answerReading').hidden = question.kind !== 'reading';
  if (question.kind === 'draw') {
    quizPad.set(((question.answer ?? []) as Stroke[]).map((stroke) => stroke.slice()));
    query('#quizKeys').textContent = 'Enter for next, Ctrl+Z to undo, R to replay';
  } else if (question.kind === 'meaning') {
    query('#answerMeaning').innerHTML = question
      .choices!.map(
        (choice, index) =>
          `<button type="button" data-choice="${index}" aria-pressed="${question.answer === choice}"><small>${index + 1}</small>${escapeHtml(choice)}</button>`,
      )
      .join('');
    query('#quizKeys').textContent = 'Keys 1 to 6 to choose, Enter for next';
  } else {
    const input = query<HTMLInputElement>('#readingInput');
    input.value = typeof question.answer === 'string' ? question.answer : '';
    input.readOnly = !!question.revealed;
    setTimeout(() => input.focus(), 30);
    query('#quizKeys').textContent = 'Romaji or kana, Enter for next';
  }
}

function renderQuestion(): void {
  const question = currentQuestion();
  if (!quiz || !question) return;
  const total = quiz.questions.length;
  query('#quizCount').textContent = `${quiz.index + 1} / ${total}`;
  query('#quizBar').style.width = `${(100 * quiz.index) / total}%`;
  renderPrompt(question);
  renderAnswer(question);
  const isLast = quiz.index === total - 1;
  query('#quizNext').textContent = settings.showAnswers && !question.revealed ? 'Check' : isLast ? 'Finish' : 'Next';
  query('#quizFeedback').textContent = settings.showAnswers ? '' : 'Answers stay hidden until the end.';
  query('#quizRetry').hidden = true;
  if (question.revealed) showFeedback(question);
  quitArmed = false;
  query('#quizQuit').textContent = 'Quit';
}

/** With "Show answers as I go": say right or wrong straight after each question. */
function showFeedback(question: Question): void {
  const right = markAnswer(question);
  const info = kanjiInfo(question.kanji);
  const word = wordOf(question);
  const answer = {
    draw: `<span class="jp">${info.kanji}</span> ${escapeHtml(info.meaning)}`,
    meaning: escapeHtml(info.meaning),
    reading: `<span class="jp">${escapeHtml(word.reading)}</span>`,
  }[question.kind];
  let feedback = right ? `<b class="right">Right</b> · ${answer}` : `<b class="wrong">Wrong</b> · it’s ${answer}`;
  if (question.check?.looksLike)
    feedback += ` · yours looks more like <span class="jp">${question.check.looksLike}</span>`;
  if (question.check?.notes.length) feedback += ` · ${question.check.notes.join(', ')}`;
  if (question.firstAnswerRight === false && right) feedback += ' · on a retry, so the first answer still counts';
  query('#quizFeedback').innerHTML = feedback;
  query('#quizRetry').hidden = right;
  if (question.kind === 'meaning') {
    for (const button of queryAll('#answerMeaning button')) {
      const choice = question.choices![Number(button.dataset.choice)];
      button.classList.toggle('isRight', choice === info.meaning);
      button.classList.toggle('isWrong', choice === question.answer && choice !== info.meaning);
    }
  }
}

function next(): void {
  const question = currentQuestion();
  if (!quiz || !question) return;
  if (settings.showAnswers && !question.revealed) {
    question.revealed = true;
    question.firstAnswerRight ??= isRight(question);
    saveLiveQuiz();
    renderQuestion();
    if (question.kind !== 'draw') autoPlay();
    return;
  }
  // check drawings one by one, so a long quiz doesn't stall at the end
  if (question.kind === 'draw') markAnswer(question);
  if (quiz.index < quiz.questions.length - 1) {
    quiz.index++;
    saveLiveQuiz();
    renderQuestion();
    autoPlay();
    return;
  }
  const finished = quiz;
  quiz = null;
  saveLiveQuiz();
  finishQuiz(finished);
}

function retry(): void {
  const question = currentQuestion();
  if (!question) return;
  question.revealed = false;
  question.answer = null;
  delete question.check;
  saveLiveQuiz();
  renderQuestion();
}

function quit(): void {
  if (!quitArmed && quiz?.questions.some(isAnswered)) {
    quitArmed = true;
    query('#quizQuit').textContent = 'Quit for real?';
    return;
  }
  const grade = quiz?.grade;
  quiz = null;
  saveLiveQuiz();
  show(grade ? 'browse' : 'today');
}

function choose(index: number): void {
  const question = currentQuestion();
  const choice = question?.choices?.[index];
  if (!question || !choice || question.revealed) return;
  question.answer = choice;
  saveLiveQuiz();
  for (const button of queryAll('#answerMeaning button')) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.choice) === index));
  }
}

function onKey(event: KeyboardEvent): void {
  const question = currentQuestion();
  if (getView() !== 'quiz' || !question) return;
  // Enter on a button presses that button, except on the meaning already picked
  const button = (event.target as Element).closest('button, a');
  const mayAdvance = !button || button.matches('#answerMeaning [aria-pressed="true"]');
  if (event.key === 'Enter' && mayAdvance && !event.isComposing) {
    event.preventDefault();
    next();
  } else if ((event.ctrlKey || event.metaKey) && event.key === 'z' && question.kind === 'draw') {
    event.preventDefault();
    if (!question.revealed) quizPad.undo();
  } else if (question.kind === 'meaning' && /^[1-6]$/.test(event.key)) {
    choose(Number(event.key) - 1);
  } else if (event.key === 'r' && question.kind !== 'reading' && !event.ctrlKey && !event.metaKey) {
    play();
  }
}

export function initQuiz(): void {
  // drop a saved quiz this version can't read
  if (quiz && (!Array.isArray(quiz.questions) || !quiz.questions[quiz.index])) quiz = null;
  onShow('quiz', renderQuestion);
  query('#quizNext').addEventListener('click', next);
  query('#quizRetry').addEventListener('click', retry);
  query('#quizQuit').addEventListener('click', quit);
  query('#quizPlay').addEventListener('click', play);
  query('#quizUndo').addEventListener('click', () => !currentQuestion()?.revealed && quizPad.undo());
  query('#quizClear').addEventListener('click', () => !currentQuestion()?.revealed && quizPad.clear());
  query('#answerMeaning').addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('[data-choice]');
    if (button) choose(Number(button.dataset.choice));
  });
  query<HTMLInputElement>('#readingInput').addEventListener('input', (event) => {
    const question = currentQuestion();
    if (question?.kind !== 'reading' || question.revealed) return;
    question.answer = (event.target as HTMLInputElement).value;
    saveLiveQuiz();
  });
  addEventListener('keydown', onKey);
}
