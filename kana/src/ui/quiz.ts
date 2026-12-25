import { checkDrawing, isCorrect, strokesOf } from '../check';
import { escapeHtml, query, queryAll } from '../dom';
import { soundIsAmbiguous } from '../kana';
import { createPad } from '../pad';
import { onShow, show, state } from '../state';
import { autoSpeak, isSilent, speak } from '../speech';
import type { Question, Quiz } from '../types';
import { finishQuiz } from './results';

const quizPad = createPad(query<HTMLCanvasElement>('#qPad'), (strokes) => {
  const question = currentQuestion();
  if (question?.type === 'draw') question.answer = strokes.map((stroke) => stroke.slice());
});

/** Quit needs a second tap, so one stray click doesn't end the quiz. */
let quitArmed = false;

function activeQuiz(): Quiz {
  return state.quiz!;
}

function currentQuestion(): Question | undefined {
  return state.quiz?.questions[state.quiz.index];
}

function showingAnswers(): boolean {
  return !!state.settings?.showAnswers;
}

/** On draw questions, the button turns into the romaji in the same place, so nothing around it moves. */
function renderRomajiButton(question: Question): void {
  const button = query<HTMLButtonElement>('#qShowRomaji');
  button.textContent = question.romajiShown ? question.romaji : 'Show romaji';
  button.disabled = !!question.romajiShown;
}

function renderQuestion(): void {
  const quiz = activeQuiz();
  const question = quiz.questions[quiz.index];
  const total = quiz.questions.length;
  query('#qCount').textContent = `${quiz.index + 1} / ${total}`;
  query('#qBar').style.width = `${(quiz.index / total) * 100}%`;

  for (const selector of ['#aDraw', '#aListen', '#aRead']) query(selector).classList.add('hide');
  query('#qKana').textContent = '';
  query('#qRom').textContent = '';
  query('#qPlay').classList.remove('hide');
  query('#qShowRomaji').classList.add('hide');

  if (question.type === 'draw') {
    query('#qAsk').textContent = `Write this in ${question.script}`;
    if (state.settings?.drawingPrompt === 'romaji' || isSilent() || soundIsAmbiguous(question)) {
      query('#qRom').textContent = question.romaji;
    } else {
      query('#qShowRomaji').classList.remove('hide');
      renderRomajiButton(question);
    }
    query('#aDraw').classList.remove('hide');
    quizPad.set(strokesOf(question).map((stroke) => stroke.slice()));
    query('#qKeys').textContent = 'Enter for next, Ctrl+Z to undo, R to replay';
    autoSpeak(question.hiragana);
  } else if (question.type === 'listen') {
    query('#qAsk').textContent = `Which ${question.script} did you hear?`;
    if (isSilent()) query('#qRom').textContent = question.romaji;
    const choiceBox = query('#aListen');
    choiceBox.classList.remove('hide');
    choiceBox.innerHTML = (question.choices || [])
      .map(
        (choice, index) =>
          `<button type="button" data-choice="${choice}" aria-pressed="${question.answer === choice}"><small>${index + 1}</small>${choice}</button>`,
      )
      .join('');
    query('#qKeys').textContent = 'Keys 1 to 6 to choose, Enter for next, R to replay';
    autoSpeak(question.hiragana);
  } else {
    query('#qAsk').textContent = 'Type the romaji';
    query('#qPlay').classList.add('hide');
    query('#qKana').textContent = question.kana;
    query('#aRead').classList.remove('hide');
    const input = query<HTMLInputElement>('#qIn');
    input.value = typeof question.answer === 'string' ? question.answer : '';
    setTimeout(() => input.focus(), 30);
    query('#qKeys').textContent = 'Enter for next';
  }

  const isLast = quiz.index === total - 1;
  query('#next').textContent = showingAnswers() && !question.revealed ? 'Check' : isLast ? 'Finish' : 'Next';
  query('#qFb').textContent = showingAnswers() ? '' : 'Answers stay hidden until the end.';
  query('#retry').classList.add('hide');
  if (showingAnswers() && question.revealed) showFeedback(question);
  quitArmed = false;
  query('#quit').textContent = 'Quit';
}

function choose(choice: string): void {
  const question = currentQuestion();
  if (!question || question.revealed) return;
  question.answer = choice;
  for (const button of queryAll('#aListen button')) {
    button.setAttribute('aria-pressed', String(button.dataset.choice === choice));
  }
}

/** With "Show answers as I go": say right or wrong straight after each question. */
function showFeedback(question: Question): void {
  const correct = isCorrect(question);
  const answer = `<span class="jp" style="font-size:26px;color:var(--ink);vertical-align:middle">${question.kana}</span> ${question.romaji}`;
  let feedback =
    correct === true
      ? `<b class="fbok">Right</b> · ${answer}`
      : correct === false
        ? `<b class="fbno">Wrong</b> · the answer is ${answer}`
        : `Compare with ${answer}`;
  if (question.type === 'draw' && question.check && !question.check.passed && question.check.looksLike) {
    feedback += ` · yours looks more like <span class="jp" style="font-size:20px;color:var(--ink)">${escapeHtml(question.check.looksLike)}</span>`;
  }
  if (question.firstTry && correct === true) feedback += ' · on a retry, so the first answer still counts';
  query('#qFb').innerHTML = feedback;
  query('#retry').classList.toggle('hide', correct !== false);
  if (question.type === 'listen') {
    for (const button of queryAll('#aListen button')) {
      button.classList.toggle('isok', button.dataset.choice === question.kana);
      button.classList.toggle('isno', button.dataset.choice === question.answer && question.answer !== question.kana);
    }
  }
}

function next(): void {
  const quiz = activeQuiz();
  const question = quiz.questions[quiz.index];
  if (showingAnswers() && !question.revealed) {
    const strokes = strokesOf(question);
    if (question.type === 'draw' && state.settings?.autoCheck !== false && strokes.length) {
      question.check = checkDrawing(strokes, question.kana);
    }
    question.revealed = true;
    showFeedback(question);
    autoSpeak(question.hiragana);
    query('#next').textContent = quiz.index === quiz.questions.length - 1 ? 'Finish' : 'Next';
    return;
  }
  if (quiz.index < quiz.questions.length - 1) {
    quiz.index++;
    show('quiz');
  } else {
    finishQuiz();
  }
}

/** Try a wrong answer again. The first answer is kept and is the one that counts. */
function tryAgain(): void {
  const question = currentQuestion();
  if (!question?.revealed) return;
  if (!question.firstTry) question.firstTry = { answer: question.answer, check: question.check };
  question.answer = null;
  question.check = null;
  question.revealed = false;
  question.attempts = (question.attempts || 1) + 1;
  show('quiz');
}

function handleKey(event: KeyboardEvent): void {
  if (state.view !== 'quiz') return;
  const question = currentQuestion()!;
  if (event.key === 'Enter') {
    event.preventDefault();
    next();
    return;
  }
  if (question.type === 'read') return; // typing goes into the box
  if ((event.ctrlKey || event.metaKey) && event.key === 'z' && question.type === 'draw') {
    event.preventDefault();
    quizPad.undo();
    return;
  }
  if (event.key === 'r' || event.key === 'R') {
    speak(question.hiragana);
    return;
  }
  if (question.type === 'listen' && /^[1-6]$/.test(event.key)) {
    const choice = question.choices?.[Number(event.key) - 1];
    if (choice) choose(choice);
  }
}

export function initQuiz(): void {
  onShow('quiz', renderQuestion);
  query('#qPlay').addEventListener('click', () => speak(currentQuestion()!.hiragana));
  query('#qShowRomaji').addEventListener('click', () => {
    const question = currentQuestion()!;
    question.romajiShown = true;
    renderRomajiButton(question);
  });
  query('#undo').addEventListener('click', () => quizPad.undo());
  query('#clr').addEventListener('click', () => quizPad.clear());
  query('#aListen').addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('button');
    if (button?.dataset.choice) choose(button.dataset.choice);
  });
  query('#qIn').addEventListener('input', (event) => {
    const question = currentQuestion()!;
    const input = event.target as HTMLInputElement;
    if (question.revealed) input.value = typeof question.answer === 'string' ? question.answer : '';
    else question.answer = input.value;
  });
  query('#next').addEventListener('click', next);
  query('#retry').addEventListener('click', tryAgain);
  query('#quit').addEventListener('click', () => {
    if (!quitArmed) {
      quitArmed = true;
      query('#quit').textContent = 'Tap again to quit';
      return;
    }
    state.quiz = null;
    show('setup');
  });
  addEventListener('keydown', handleKey);
}
