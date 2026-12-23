/*
 * Stroke-matching kanji grader, grown from the one in Ridge's Kana Check.
 * Reference strokes come from KanjiVG (CC BY-SA 3.0, Ulrich Apel).
 *
 * The drawing and the reference are scaled to the same box and every stroke is resampled to a fixed
 * number of points. Strokes are matched in order, letting one drawn stroke cover two reference
 * strokes (and the other way round), so joined or split strokes still match. If that fails, they are
 * matched in any order, so a right shape in the wrong order passes with a note. A drawing passes when
 * its score is under the threshold and no similar kanji scores clearly better.
 */
import { kanjiWithStrokes, referenceStrokes } from './data';
import type { DrawingCheck, Point, Stroke } from './types';

interface PairCost {
  cost: number;
  reversed: boolean;
}

interface Match {
  score: number;
  hasReversedStroke: boolean;
  anyOrder: boolean;
}

/** A stroke, or a run of joined strokes, ready to compare. */
interface Sampled {
  points: Point[];
  length: number;
}

/** points per resampled stroke */
const SAMPLE_COUNT = 24;
/** points for the quick whole-drawing comparison that picks the rivals */
const OUTLINE_COUNT = 48;
/** how many similar kanji get the full comparison */
const RIVAL_COUNT = 14;
/** extra cost for a stroke drawn in the wrong direction */
const REVERSED_PENALTY = 0.1;
/** extra cost per stroke joined or split */
const MERGE_PENALTY = 0.03;
/** extra cost when a "joined" stroke is too short to cover both, so a stroke is really missing */
const MISSING_PENALTY = 0.35;
/** extra score for matching the strokes out of order */
const ANY_ORDER_PENALTY = 0.01;
/** a drawing passes under this score… */
const PASS_THRESHOLD = 0.18;
/** …and if no other kanji scores better than this many times its score */
const RIVAL_MARGIN = 1.06;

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

/** Spread points evenly along a polyline. */
function resample(points: Point[], count = SAMPLE_COUNT): Point[] {
  if (points.length < 2) return Array(count).fill(points[0]);
  const totalLength = pathLength(points);
  if (!totalLength) return Array(count).fill(points[0]);
  const spacing = totalLength / (count - 1);
  const samples: Point[] = [points[0]];
  let carried = 0;
  let nextIndex = 1;
  let previous = points[0];
  while (samples.length < count - 1 && nextIndex < points.length) {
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
  while (samples.length < count) samples.push(points[points.length - 1]);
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

/** Average distance between two equally long lists of points. */
function averageDistance(first: Point[], second: Point[], reversed = false): number {
  let total = 0;
  const last = second.length - 1;
  for (let index = 0; index <= last; index++) {
    total += distance(first[reversed ? last - index : index], second[index]);
  }
  return total / second.length;
}

function sample(stroke: Stroke): Sampled {
  return { points: resample(stroke), length: pathLength(stroke) };
}

/** Compare a drawn stroke with a reference stroke, in either direction. */
function comparePair(drawn: Sampled, reference: Sampled): PairCost {
  const forward = averageDistance(drawn.points, reference.points);
  const backward = averageDistance(drawn.points, reference.points, true) + REVERSED_PENALTY;
  return backward < forward ? { cost: backward, reversed: true } : { cost: forward, reversed: false };
}

/** Join neighbouring strokes into one; its length leaves out the jump between them. */
function joinNeighbours(strokes: Stroke[], samples: Sampled[]): Sampled[] {
  return strokes.slice(1).map((stroke, index) => ({
    points: resample([...strokes[index], ...stroke]),
    length: samples[index].length + samples[index + 1].length,
  }));
}

interface Prepared {
  strokes: Stroke[];
  singles: Sampled[];
  pairs: Sampled[];
}

function prepare(strokes: Stroke[]): Prepared {
  const normalized = normalize(strokes);
  const singles = normalized.map(sample);
  return { strokes: normalized, singles, pairs: joinNeighbours(normalized, singles) };
}

interface Step {
  total: number;
  worst: number;
  reversed: boolean;
}

/** Find the cheapest way to match the drawn strokes, in order, to the reference strokes. */
function matchInOrder(drawn: Prepared, reference: Prepared): Match | null {
  const drawnTotal = drawn.singles.length;
  const referenceTotal = reference.singles.length;
  const slack = Math.min(3, Math.max(1, Math.round(referenceTotal * 0.25)));
  if (Math.abs(drawnTotal - referenceTotal) > slack) return null;
  const best: (Step | null)[][] = Array.from({ length: drawnTotal + 1 }, () =>
    Array<Step | null>(referenceTotal + 1).fill(null),
  );
  best[0][0] = { total: 0, worst: 0, reversed: false };

  const advance = (
    from: Step,
    drawnEnd: number,
    referenceEnd: number,
    pair: PairCost,
    extra: number,
    weight: number,
  ) => {
    const cost = pair.cost + extra;
    const total = from.total + cost * weight;
    const current = best[drawnEnd][referenceEnd];
    if (current && current.total <= total) return;
    best[drawnEnd][referenceEnd] = {
      total,
      worst: Math.max(from.worst, cost),
      reversed: from.reversed || pair.reversed,
    };
  };

  for (let drawnIndex = 0; drawnIndex <= drawnTotal; drawnIndex++) {
    for (let referenceIndex = 0; referenceIndex <= referenceTotal; referenceIndex++) {
      const from = best[drawnIndex][referenceIndex];
      // paths far from the diagonal can't pay off
      if (!from || Math.abs(drawnIndex - referenceIndex) > slack) continue;
      const drawnStroke = drawn.singles[drawnIndex];
      const referenceStroke = reference.singles[referenceIndex];
      if (drawnStroke && referenceStroke) {
        advance(from, drawnIndex + 1, referenceIndex + 1, comparePair(drawnStroke, referenceStroke), 0, 1);
      }
      const joinedReference = reference.pairs[referenceIndex];
      if (drawnStroke && joinedReference) {
        const missing = drawnStroke.length < joinedReference.length * 0.9 ? MISSING_PENALTY : 0;
        const pair = comparePair(drawnStroke, joinedReference);
        advance(from, drawnIndex + 1, referenceIndex + 2, pair, MERGE_PENALTY + missing, 2);
      }
      const joinedDrawn = drawn.pairs[drawnIndex];
      if (joinedDrawn && referenceStroke) {
        const surplus = joinedDrawn.length > referenceStroke.length * 1.25 + 0.04 ? MISSING_PENALTY : 0;
        const pair = comparePair(joinedDrawn, referenceStroke);
        advance(from, drawnIndex + 2, referenceIndex + 1, pair, MERGE_PENALTY + surplus, 1);
      }
    }
  }
  const end = best[drawnTotal][referenceTotal];
  if (!end) return null;
  return {
    score: 0.6 * (end.total / referenceTotal) + 0.4 * end.worst,
    hasReversedStroke: end.reversed,
    anyOrder: false,
  };
}

/** Match the strokes one to one in any order, always taking the closest remaining pair. */
function matchAnyOrder(drawn: Prepared, reference: Prepared): Match | null {
  const count = drawn.singles.length;
  if (count !== reference.singles.length || count < 2) return null;
  const pairs: { drawnIndex: number; referenceIndex: number; pair: PairCost }[] = [];
  drawn.singles.forEach((drawnStroke, drawnIndex) =>
    reference.singles.forEach((referenceStroke, referenceIndex) =>
      pairs.push({ drawnIndex, referenceIndex, pair: comparePair(drawnStroke, referenceStroke) }),
    ),
  );
  pairs.sort((first, second) => first.pair.cost - second.pair.cost);
  const usedDrawn = new Set<number>();
  const usedReference = new Set<number>();
  let total = 0;
  let worst = 0;
  let reversed = false;
  for (const { drawnIndex, referenceIndex, pair } of pairs) {
    if (usedDrawn.has(drawnIndex) || usedReference.has(referenceIndex)) continue;
    usedDrawn.add(drawnIndex);
    usedReference.add(referenceIndex);
    total += pair.cost;
    worst = Math.max(worst, pair.cost);
    reversed ||= pair.reversed;
  }
  return {
    score: 0.6 * (total / count) + 0.4 * worst + ANY_ORDER_PENALTY,
    hasReversedStroke: reversed,
    anyOrder: true,
  };
}

function match(drawn: Prepared, reference: Prepared): Match | null {
  const inOrder = matchInOrder(drawn, reference);
  const anyOrder = matchAnyOrder(drawn, reference);
  if (!inOrder || !anyOrder) return inOrder ?? anyOrder;
  return anyOrder.score < inOrder.score ? anyOrder : inOrder;
}

const preparedCache = new Map<string, Prepared>();
function preparedReference(kanji: string): Prepared {
  let prepared = preparedCache.get(kanji);
  if (!prepared) {
    prepared = prepare(referenceStrokes(kanji));
    preparedCache.set(kanji, prepared);
  }
  return prepared;
}

interface Outline {
  kanji: string;
  strokeCount: number;
  points: Point[];
}

let outlines: Outline[] | null = null;
/** The kanji whose strokes, run together in order, lie closest to the drawing's. */
function findRivals(drawn: Prepared, target: string): string[] {
  outlines ??= Array.from(kanjiWithStrokes(), ([kanji, strokes]) => ({
    kanji,
    strokeCount: strokes.length,
    points: resample(normalize(strokes).flat(), OUTLINE_COUNT),
  }));
  const drawnOutline = resample(drawn.strokes.flat(), OUTLINE_COUNT);
  return outlines
    .filter((outline) => outline.kanji !== target && Math.abs(outline.strokeCount - drawn.strokes.length) <= 1)
    .map((outline) => ({ kanji: outline.kanji, gap: averageDistance(drawnOutline, outline.points) }))
    .sort((first, second) => first.gap - second.gap)
    .slice(0, RIVAL_COUNT)
    .map((rival) => rival.kanji);
}

/** Check a drawing (strokes in 0..1 pad coordinates) against the kanji that was asked for. */
export function checkDrawing(strokes: Stroke[], target: string): DrawingCheck & { score: number } {
  const cleaned = strokes
    .filter((stroke) => stroke.length)
    // a single tap becomes a tiny line so it still has a direction
    .map((stroke) => (stroke.length === 1 ? [stroke[0], [stroke[0][0] + 0.002, stroke[0][1] + 0.002]] : stroke));
  if (!cleaned.length) return { passed: false, looksLike: null, notes: [], score: Infinity };
  const drawn = prepare(cleaned);
  const reference = preparedReference(target);
  const fit = match(drawn, reference);
  const fitScore = fit?.score ?? Infinity;

  let rivalScore = Infinity;
  let rivalKanji: string | null = null;
  for (const kanji of findRivals(drawn, target)) {
    const rival = match(drawn, preparedReference(kanji));
    if (rival && rival.score < rivalScore) {
      rivalScore = rival.score;
      rivalKanji = kanji;
    }
  }

  const passed = !!fit && fitScore <= PASS_THRESHOLD && fitScore <= rivalScore * RIVAL_MARGIN;
  const notes: string[] = [];
  const usual = reference.strokes.length;
  if (passed && fit.anyOrder) notes.push('the shape is right but the stroke order is different');
  if (passed && fit.hasReversedStroke) notes.push('a stroke went the other way');
  if (drawn.strokes.length !== usual) {
    notes.push(`you used ${drawn.strokes.length} stroke${drawn.strokes.length === 1 ? '' : 's'}, usual is ${usual}`);
  }
  const looksLike = !passed && rivalScore < fitScore && rivalScore <= PASS_THRESHOLD ? rivalKanji : null;
  return { passed, looksLike, notes, score: fitScore };
}
