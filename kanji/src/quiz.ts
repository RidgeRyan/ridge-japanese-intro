/** Builds a quiz and marks its answers. */
import { allKanji, kanjiInfo } from './data';
import { checkDrawing } from './grader';
import { entries } from './progress';
import { readingMatches } from './reading';
import { dayNumber, learnedEarlier, learnedOn } from './schedule';
import { settings } from './store';
import type { KanjiInfo, Question, QuestionKind, Quiz, Stroke, Word } from './types';

export function shuffle<Item>(items: Item[]): Item[] {
  const shuffled = items.slice();
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

/** The kanji of the daily quiz: today's new ones, and as many from earlier days as the settings say. */
export function kanjiToQuiz(): { today: string[]; earlier: string[] } {
  const day = dayNumber();
  return { today: learnedOn(entries, day), earlier: learnedEarlier(entries, day, settings.earlierPerQuiz) };
}

/** Rotate through a kanji's words by day, skipping words that show other kanji from the quiz when possible. */
function pickWord(info: KanjiInfo, day: number, quizzed: string[], avoid: number): number {
  const indexes = info.words.map((_, index) => index);
  const usable = indexes.filter((index) => index !== avoid);
  const clean = usable.filter(
    (index) => ![...info.words[index].word].some((other) => other !== info.kanji && quizzed.includes(other)),
  );
  const pool = clean.length ? clean : usable.length ? usable : indexes;
  return pool[day % pool.length];
}

function meaningParts(info: KanjiInfo): Set<string> {
  return new Set([info.meaning, ...info.also].flatMap((meaning) => meaning.toLowerCase().split(/[^a-z]+/)));
}

/** Six meanings to pick from: kanji of similar difficulty whose meanings don't overlap. */
function meaningChoices(info: KanjiInfo): string[] {
  const own = meaningParts(info);
  const position = allKanji.indexOf(info);
  const nearby = allKanji.slice(Math.max(0, position - 60), position + 60);
  const choices = [info.meaning];
  for (const other of shuffle(nearby)) {
    if (choices.length === 6) break;
    if (other === info || choices.includes(other.meaning)) continue;
    const overlaps = [...meaningParts(other)].some((part) => part.length > 2 && own.has(part));
    if (!overlaps) choices.push(other.meaning);
  }
  return shuffle(choices);
}

/**
 * Every kanji is drawn once and then read once, by meaning or by typing a word, taking turns by day.
 * With drawing turned off, each remaining kind is asked. Drawing comes first so later questions
 * don't give the kanji away.
 */
export function buildQuiz(kanjiList: string[], kinds: QuestionKind[], day: number, grade?: number): Quiz {
  const drawing: Question[] = [];
  const reading: Question[] = [];
  const readingKinds = kinds.filter((kind) => kind !== 'draw');
  shuffle(kanjiList).forEach((kanji) => {
    const info = kanjiInfo(kanji);
    let drawnWord = -1;
    if (kinds.includes('draw')) {
      drawnWord = pickWord(info, day, kanjiList, -1);
      drawing.push({ kind: 'draw', kanji, wordIndex: drawnWord, answer: null });
    }
    const turn = day + allKanji.indexOf(info);
    const asked = kinds.includes('draw')
      ? readingKinds.filter((_, index) => index === turn % readingKinds.length)
      : readingKinds;
    for (const kind of asked) {
      if (kind === 'meaning') reading.push({ kind, kanji, wordIndex: 0, choices: meaningChoices(info), answer: null });
      else reading.push({ kind, kanji, wordIndex: pickWord(info, day, [], drawnWord), answer: null });
    }
  });
  return { id: Date.now(), day, index: 0, grade, questions: [...drawing, ...shuffle(reading)] };
}

/** How many questions a quiz on this many kanji will have. */
export function questionCount(kanjiCount: number, kinds: QuestionKind[]): number {
  return kanjiCount * Math.min(2, kinds.length);
}

export function wordOf(question: Question): Word {
  return kanjiInfo(question.kanji).words[question.wordIndex];
}

/** All readings a written word has in the data, so 一日 can be ついたち or いちにち. */
function readingsOf(word: Word, kanji: string): string[] {
  return kanjiInfo(kanji)
    .words.filter((other) => other.word === word.word)
    .map((other) => other.reading);
}

/** Mark the answer as it stands, before anyone overrules it. */
export function markAnswer(question: Question): boolean {
  if (question.kind === 'draw') {
    const strokes = (question.answer ?? []) as Stroke[];
    // kept until the drawing changes, so long quizzes don't check every drawing again and again
    question.check ??= strokes.length
      ? checkDrawing(strokes, question.kanji)
      : { passed: false, looksLike: null, notes: [] };
    return question.check.passed;
  }
  if (question.kind === 'meaning') return question.answer === kanjiInfo(question.kanji).meaning;
  return readingMatches(String(question.answer ?? ''), readingsOf(wordOf(question), question.kanji));
}

export function isAnswered(question: Question): boolean {
  return !!question.answer?.length;
}

/** The result that counts: the person's own verdict, then the first try, then the check. */
export function isRight(question: Question): boolean {
  return question.overruled ?? question.firstAnswerRight ?? markAnswer(question);
}

/** A kanji is right when all of its questions are. */
export function resultsByKanji(questions: Question[]): Map<string, boolean> {
  const results = new Map<string, boolean>();
  for (const question of questions) {
    results.set(question.kanji, (results.get(question.kanji) ?? true) && isRight(question));
  }
  return results;
}
