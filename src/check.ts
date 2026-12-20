import { createGrader } from './grader';
import { ALL, conv, okRead } from './kana';
import KVG from './kvg.json';
import type { AutoResult, Item, Stroke } from './types';

export const grader = createGrader(KVG as Record<string, number[][]>);

/** Every kana in both scripts, so a drawing is compared against all of them. */
let candidates: string[] | null = null;

/** Check a drawing automatically. Returns null if the check itself failed. */
export function autoCheck(strokes: Stroke[], kana: string): AutoResult | null {
  try {
    candidates ??= [...ALL.map((x) => conv(x, 'h')), ...ALL.map((x) => conv(x, 'k'))];
    const r = grader.grade(strokes, kana, candidates);
    return { ok: !!r.ok, looks: r.looks || null, notes: r.notes || [] };
  } catch {
    return null;
  }
}

/** true = right, false = wrong, null = a drawing still waiting to be marked. */
export function gradeItem(it: Item): boolean | null {
  if (it.type === 'draw') {
    if (!Array.isArray(it.ans) || !it.ans.length) return false;
    if (it.mark != null) return it.mark;
    return it.auto ? it.auto.ok : null;
  }
  if (it.type === 'listen') return it.ans === it.k;
  return okRead(it, it.ans);
}

export const strokesOf = (it: Item): Stroke[] => (Array.isArray(it.ans) ? it.ans : []);
