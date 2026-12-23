import { createGrader } from './grader';
import { ALL_KANA, inScript, isCorrectRomaji } from './kana';
import strokeData from './kvg.json';
import type { CheckResult, Question, Stroke } from './types';

export const grader = createGrader(strokeData as Record<string, number[][]>);

/** Every kana in both scripts, so a drawing is compared against all of them. */
let allCandidates: string[] | null = null;

/** Check a drawing automatically. Returns null if the check itself failed. */
export function checkDrawing(strokes: Stroke[], kana: string): CheckResult | null {
  try {
    allCandidates ??= [
      ...ALL_KANA.map((entry) => inScript(entry, 'hiragana')),
      ...ALL_KANA.map((entry) => inScript(entry, 'katakana')),
    ];
    const result = grader.grade(strokes, kana, allCandidates);
    return { passed: result.passed, looksLike: result.looksLike || null, notes: result.notes || [] };
  } catch {
    return null;
  }
}

export function strokesOf(question: Question): Stroke[] {
  return Array.isArray(question.answer) ? question.answer : [];
}

/** true = right, false = wrong, null = a drawing still waiting to be marked. */
export function isCorrect(question: Question): boolean | null {
  if (question.type === 'draw') {
    if (!strokesOf(question).length) return false;
    if (question.mark != null) return question.mark;
    return question.check ? question.check.passed : null;
  }
  if (question.type === 'listen') return question.answer === question.kana;
  return isCorrectRomaji(question, question.answer);
}
