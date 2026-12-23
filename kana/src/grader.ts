/*
 * Stroke-matching kana grader.
 * Reference strokes come from KanjiVG (CC BY-SA 3.0, Ulrich Apel), see NOTICE.
 *
 * Each stroke is resampled to a fixed number of points and the whole drawing is normalised by its
 * bounding box. A dynamic-programming alignment lets one drawn stroke cover up to three reference
 * strokes (and the other way round), so joined or split strokes still match. A reversed stroke costs
 * a penalty. A drawing passes when its score is under the threshold and no other kana scores clearly
 * better.
 */
import type { Point, Stroke } from './types';

type StrokeData = Record<string, number[][]>;

interface PairCost {
  cost: number;
  reversed: boolean;
}

/** One step of the alignment: drawn strokes [drawnStart, +drawnCount) matched to reference strokes [referenceStart, +referenceCount). */
interface AlignedGroup {
  drawnStart: number;
  referenceStart: number;
  drawnCount: number;
  referenceCount: number;
  pairCost: PairCost;
}

interface Alignment {
  averageCost: number;
  worstCost: number;
  groups: AlignedGroup[];
  hasReversedStroke: boolean;
  score: number;
}

export interface GradeResult {
  passed: boolean;
  blank?: boolean;
  score?: number;
  looksLike?: string | null;
  notes?: string[];
}

/** points per resampled stroke */
const SAMPLE_COUNT = 24;
/** extra cost for a stroke drawn in the wrong direction */
const REVERSED_PENALTY = 0.2;
/** extra cost per stroke joined or split */
const MERGE_PENALTY = 0.025;
/** a drawing passes under this score… */
const PASS_THRESHOLD = 0.16;
/** …and if no other kana scores better than this many times its score */
const RIVAL_MARGIN = 1.05;

/** pairs that are drawn identically in both scripts */
const SAME_SHAPE = [
  ['へ', 'ヘ'],
  ['べ', 'ベ'],
  ['ぺ', 'ペ'],
];
const HANDAKUTEN = 'ぱぴぷぺぽパピプペポ';

function isSameShape(first: string, second: string): boolean {
  return first === second || SAME_SHAPE.some((pair) => pair.includes(first) && pair.includes(second));
}

function hasHandakuten(kana: string): boolean {
  return kana.length === 1 && HANDAKUTEN.includes(kana);
}

/** has a dakuten and a handakuten sibling (ば → ぱ) */
function hasDakutenWithSibling(kana: string): boolean {
  return kana.length === 1 && HANDAKUTEN.includes(String.fromCharCode(kana.charCodeAt(0) + 1));
}

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function boundsOf(points: Iterable<Point>): Bounds {
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [pointX, pointY] of points) {
    bounds.minX = Math.min(bounds.minX, pointX);
    bounds.minY = Math.min(bounds.minY, pointY);
    bounds.maxX = Math.max(bounds.maxX, pointX);
    bounds.maxY = Math.max(bounds.maxY, pointY);
  }
  return bounds;
}

const distance = (from: Point, to: Point) => Math.hypot(to[0] - from[0], to[1] - from[1]);

function pathLength(points: Point[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index++) total += distance(points[index - 1], points[index]);
  return total;
}

/** Spread SAMPLE_COUNT points evenly along a polyline. */
function resample(points: Point[]): Point[] {
  if (points.length < 2) return Array(SAMPLE_COUNT).fill(points[0]);
  const totalLength = pathLength(points);
  if (!totalLength) return Array(SAMPLE_COUNT).fill(points[0]);
  const spacing = totalLength / (SAMPLE_COUNT - 1);
  const samples: Point[] = [points[0]];
  let carried = 0;
  let nextIndex = 1;
  let previous = points[0];
  while (samples.length < SAMPLE_COUNT - 1 && nextIndex < points.length) {
    const current = points[nextIndex];
    const segment = distance(previous, current);
    if (carried + segment >= spacing && segment > 0) {
      const fraction = (spacing - carried) / segment;
      const sample = [
        previous[0] + fraction * (current[0] - previous[0]),
        previous[1] + fraction * (current[1] - previous[1]),
      ];
      samples.push(sample);
      previous = sample;
      carried = 0;
    } else {
      carried += segment;
      previous = current;
      nextIndex++;
    }
  }
  while (samples.length < SAMPLE_COUNT) samples.push(points[points.length - 1]);
  return samples;
}

/** Centre the drawing and scale its longer side to 1. */
export function normalize(strokes: Stroke[]): Stroke[] {
  const bounds = boundsOf(strokes.flat());
  const size = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) || 1;
  const centreX = (bounds.minX + bounds.maxX) / 2;
  const centreY = (bounds.minY + bounds.maxY) / 2;
  return strokes.map((stroke) =>
    stroke.map(([pointX, pointY]) => [(pointX - centreX) / size + 0.5, (pointY - centreY) / size + 0.5]),
  );
}

/** Average distance between two resampled strokes. */
function averageDistance(first: Point[], second: Point[]): number {
  let total = 0;
  for (let index = 0; index < SAMPLE_COUNT; index++) total += distance(first[index], second[index]);
  return total / SAMPLE_COUNT;
}

/** Compare a group of drawn strokes with a group of reference strokes, in either direction. */
function comparePair(drawn: Point[], reference: Point[]): PairCost {
  const drawnSamples = resample(drawn);
  const referenceSamples = resample(reference);
  const forward = averageDistance(drawnSamples, referenceSamples);
  const backward = averageDistance(drawnSamples.slice().reverse(), referenceSamples);
  return backward + REVERSED_PENALTY < forward
    ? { cost: backward + REVERSED_PENALTY, reversed: true }
    : { cost: forward, reversed: false };
}

/** Group sizes the alignment may use: one-to-one, one drawn to 2–3 reference strokes, or 2–3 drawn to one. */
const GROUP_SHAPES = [
  [1, 1],
  [1, 2],
  [1, 3],
  [2, 1],
  [3, 1],
];

/** Find the cheapest way to match the drawn strokes, in order, to the reference strokes. */
function align(drawn: Stroke[], reference: Stroke[]): Omit<Alignment, 'score'> | null {
  const drawnTotal = drawn.length;
  const referenceTotal = reference.length;
  const best = Array.from({ length: drawnTotal + 1 }, () => Array<number>(referenceTotal + 1).fill(Infinity));
  const cameFrom = Array.from({ length: drawnTotal + 1 }, () =>
    Array<AlignedGroup | null>(referenceTotal + 1).fill(null),
  );
  best[0][0] = 0;
  for (let drawnIndex = 0; drawnIndex <= drawnTotal; drawnIndex++) {
    for (let referenceIndex = 0; referenceIndex <= referenceTotal; referenceIndex++) {
      const costSoFar = best[drawnIndex][referenceIndex];
      if (costSoFar === Infinity) continue;
      for (const [drawnCount, referenceCount] of GROUP_SHAPES) {
        const drawnEnd = drawnIndex + drawnCount;
        const referenceEnd = referenceIndex + referenceCount;
        if (drawnEnd > drawnTotal || referenceEnd > referenceTotal) continue;
        const pairCost = comparePair(
          drawn.slice(drawnIndex, drawnEnd).flat(),
          reference.slice(referenceIndex, referenceEnd).flat(),
        );
        const total =
          costSoFar +
          pairCost.cost * Math.max(drawnCount, referenceCount) +
          MERGE_PENALTY * (drawnCount + referenceCount - 2);
        if (total < best[drawnEnd][referenceEnd]) {
          best[drawnEnd][referenceEnd] = total;
          cameFrom[drawnEnd][referenceEnd] = {
            drawnStart: drawnIndex,
            referenceStart: referenceIndex,
            drawnCount,
            referenceCount,
            pairCost,
          };
        }
      }
    }
  }
  if (best[drawnTotal][referenceTotal] === Infinity) return null;

  const groups: AlignedGroup[] = [];
  let drawnIndex = drawnTotal;
  let referenceIndex = referenceTotal;
  while (drawnIndex || referenceIndex) {
    const group = cameFrom[drawnIndex][referenceIndex]!;
    groups.unshift(group);
    drawnIndex = group.drawnStart;
    referenceIndex = group.referenceStart;
  }
  return {
    averageCost: best[drawnTotal][referenceTotal] / referenceTotal,
    worstCost: Math.max(...groups.map((group) => group.pairCost.cost)),
    groups,
    hasReversedStroke: groups.some((group) => group.pairCost.reversed),
  };
}

/** Tell a dakuten (two short ticks) from a handakuten (small loop) by looking at the last strokes. */
function finalMark(strokes: Stroke[]): 'circle' | 'ticks' | null {
  if (strokes.length < 2) return null;
  const drawing = boundsOf(strokes.flat());
  const drawingSize = Math.hypot(drawing.maxX - drawing.minX, drawing.maxY - drawing.minY) || 1;
  const describe = (stroke: Stroke) => {
    const bounds = boundsOf(stroke);
    const length = pathLength(stroke);
    const gap = distance(stroke[0], stroke[stroke.length - 1]);
    return {
      length,
      gap,
      relativeSize: Math.hypot(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) / drawingSize,
      straightness: length ? gap / length : 1,
    };
  };
  const last = describe(strokes[strokes.length - 1]);
  // small and nearly closed: a circle
  if (last.relativeSize < 0.4 && last.length > 0 && last.gap < 0.35 * last.length) return 'circle';
  const secondLast = describe(strokes[strokes.length - 2]);
  // two small, fairly straight strokes: ticks
  if (
    last.relativeSize < 0.35 &&
    secondLast.relativeSize < 0.35 &&
    last.straightness > 0.7 &&
    secondLast.straightness > 0.7
  ) {
    return 'ticks';
  }
  return null;
}

export function createGrader(strokeData: StrokeData) {
  /** Reference strokes as [x, y] points in KanjiVG's 0..109 box. Combos are built from their two kana. */
  function referenceStrokes(kana: string): Stroke[] | null {
    const flat = strokeData[kana];
    if (flat) {
      return flat.map((coordinates) => {
        const points: Point[] = [];
        for (let index = 0; index < coordinates.length; index += 2) {
          points.push([coordinates[index], coordinates[index + 1]]);
        }
        return points;
      });
    }
    if (kana.length === 2) {
      const combined: Stroke[] = [];
      [...kana].forEach((part, position) => {
        const strokes = referenceStrokes(part);
        if (!strokes) return;
        const offsetX = position ? 54.5 : 6.5;
        for (const stroke of strokes) {
          combined.push(stroke.map(([pointX, pointY]) => [pointX * 0.44 + offsetX, pointY * 0.44 + 30.5]));
        }
      });
      return combined.length ? combined : null;
    }
    return null;
  }

  const normalizedCache: Record<string, Stroke[] | null> = {};
  function normalizedReference(kana: string): Stroke[] | null {
    if (!(kana in normalizedCache)) {
      const strokes = referenceStrokes(kana);
      normalizedCache[kana] = strokes && normalize(strokes);
    }
    return normalizedCache[kana];
  }

  function scoreAgainst(drawn: Stroke[], kana: string): Alignment | null {
    const reference = normalizedReference(kana);
    if (!reference) return null;
    const alignment = align(drawn, reference);
    return alignment && { ...alignment, score: 0.6 * alignment.averageCost + 0.4 * alignment.worstCost };
  }

  /** For combos: is the small ゃゅょ part drawn as that small kana and not another one? */
  function smallKanaMatches(drawn: Stroke[], target: string, fit: Alignment): boolean {
    const bigKanaStrokes = referenceStrokes(target[0])!.length;
    const firstSmallGroup = fit.groups.find((group) => group.referenceStart >= bigKanaStrokes);
    const groupsStayOnOneSide = fit.groups.every(
      (group) =>
        group.referenceStart >= bigKanaStrokes || group.referenceStart + group.referenceCount <= bigKanaStrokes,
    );
    if (!firstSmallGroup || firstSmallGroup.drawnStart === 0 || !groupsStayOnOneSide) return false;
    const smallPart = normalize(drawn.slice(firstSmallGroup.drawnStart));
    const ownScore = scoreAgainst(smallPart, target[1])!.score;
    const isHiraganaSmall = /[ゃゅょ]/.test(target[1]);
    const otherSmallKana = [...'ゃゅょャュョ'].filter(
      (small) => small !== target[1] && /[ゃゅょ]/.test(small) === isHiraganaSmall,
    );
    return otherSmallKana.every((small) => ownScore <= scoreAgainst(smallPart, small)!.score * RIVAL_MARGIN);
  }

  /**
   * @param strokes drawn strokes in 0..1 pad coordinates
   * @param target the kana that was asked for
   * @param candidates every kana it could be confused with
   */
  function grade(strokes: Stroke[], target: string, candidates: string[]): GradeResult {
    const mark = finalMark(strokes.filter((stroke) => stroke.length > 1));
    let rivals = candidates;
    if (mark === 'circle') rivals = rivals.filter((kana) => !hasDakutenWithSibling(kana));
    if (mark === 'ticks') rivals = rivals.filter((kana) => !hasHandakuten(kana));

    // a single tap becomes a tiny line so it still has a direction
    const drawn = normalize(
      strokes
        .filter((stroke) => stroke.length)
        .map((stroke) => (stroke.length === 1 ? [stroke[0], [stroke[0][0] + 0.002, stroke[0][1] + 0.002]] : stroke)),
    );
    if (!drawn.length) return { passed: false, blank: true };

    const fit = scoreAgainst(drawn, target);
    const smallPartOk = target.length === 2 ? !!fit && smallKanaMatches(drawn, target, fit) : true;

    let bestRival: Alignment | null = null;
    let bestRivalKana: string | null = null;
    for (const kana of rivals) {
      // skip the target, identical shapes, and combos with the same big kana (the small-kana check handles those)
      if (isSameShape(kana, target) || (target.length === 2 && kana.length === 2 && kana[0] === target[0])) continue;
      const rival = scoreAgainst(drawn, kana);
      if (rival && (!bestRival || rival.score < bestRival.score)) {
        bestRival = rival;
        bestRivalKana = kana;
      }
    }
    if (!fit) return { passed: false, looksLike: bestRivalKana };

    // a circle where ticks belong (or the reverse) is the sibling kana, whatever the shape score says
    if (hasHandakuten(target) && mark === 'ticks') {
      return { passed: false, score: fit.score, looksLike: String.fromCharCode(target.charCodeAt(0) - 1), notes: [] };
    }
    if (hasDakutenWithSibling(target) && mark === 'circle') {
      return { passed: false, score: fit.score, looksLike: String.fromCharCode(target.charCodeAt(0) + 1), notes: [] };
    }

    const passed =
      fit.score <= PASS_THRESHOLD && (!bestRival || fit.score <= bestRival.score * RIVAL_MARGIN) && smallPartOk;
    const notes: string[] = [];
    const usualStrokes = normalizedReference(target)!.length;
    if (passed && fit.hasReversedStroke) notes.push('a stroke went the other way');
    if (passed && drawn.length !== usualStrokes)
      notes.push(`you used ${drawn.length} strokes, usual is ${usualStrokes}`);
    const looksLike = !passed && bestRival && bestRival.score < fit.score ? bestRivalKana : null;
    return { passed, score: fit.score, looksLike, notes };
  }

  return { grade, referenceStrokes };
}
