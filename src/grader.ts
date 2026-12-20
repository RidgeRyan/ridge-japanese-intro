/*
 * Stroke-matching kana grader.
 * Reference strokes come from KanjiVG (CC BY-SA 3.0, Ulrich Apel), see NOTICE.
 *
 * Each stroke is resampled to N points and the whole drawing is normalised by its bounding box.
 * A dynamic-programming alignment lets one drawn stroke cover up to three reference strokes
 * (and the other way round), so joined or split strokes still match. Reversed strokes cost REV.
 * A drawing passes when its score is under T and no other kana scores clearly better.
 */
import type { Point, Stroke } from './types';

type KvgData = Record<string, number[][]>;

interface PairCost {
  c: number;
  rev: boolean;
}
interface Group {
  i: number;
  j: number;
  a: number;
  b: number;
  p: PairCost;
}
interface Alignment {
  cost: number;
  max: number;
  groups: Group[];
  rev: boolean;
  merged: boolean;
  s: number;
}

export interface GradeResult {
  ok: boolean;
  blank?: boolean;
  score?: number;
  looks?: string | null;
  notes?: string[];
}

const N = 24,
  REV = 0.2,
  MERGE = 0.025;
/** pairs that are drawn identically in both scripts */
const SAME = [
  ['へ', 'ヘ'],
  ['べ', 'ベ'],
  ['ぺ', 'ペ'],
];
const twin = (a: string, b: string) => a === b || SAME.some((p) => p.includes(a) && p.includes(b));
const HAN = 'ぱぴぷぺぽパピプペポ';
const isHan = (c: string) => c.length === 1 && HAN.includes(c);
/** has a dakuten and a handakuten sibling (ば → ぱ) */
const isDak = (c: string) => c.length === 1 && HAN.includes(String.fromCharCode(c.charCodeAt(0) + 1));

const len = (s: Point[]) => {
  let L = 0;
  for (let i = 1; i < s.length; i++) L += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
  return L;
};

function resample(s: Point[], n = N): Point[] {
  if (s.length < 2) return Array(n).fill(s[0]);
  const L = len(s),
    out: Point[] = [s[0]];
  if (!L) return Array(n).fill(s[0]);
  const step = L / (n - 1);
  let acc = 0,
    i = 1,
    prev = s[0];
  while (out.length < n - 1 && i < s.length) {
    const cur = s[i],
      d = Math.hypot(cur[0] - prev[0], cur[1] - prev[1]);
    if (acc + d >= step && d > 0) {
      const t = (step - acc) / d;
      const p = [prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])];
      out.push(p);
      prev = p;
      acc = 0;
    } else {
      acc += d;
      prev = cur;
      i++;
    }
  }
  while (out.length < n) out.push(s[s.length - 1]);
  return out;
}

export function normalize(strokes: Stroke[]): Stroke[] {
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (const s of strokes)
    for (const [x, y] of s) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  const sc = Math.max(x1 - x0, y1 - y0) || 1,
    cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  return strokes.map((s) => s.map(([x, y]) => [(x - cx) / sc + 0.5, (y - cy) / sc + 0.5]));
}

const cat = (ss: Stroke[]): Point[] => ([] as Point[]).concat(...ss);
const dist = (a: Point[], b: Point[]) => {
  let t = 0;
  for (let i = 0; i < N; i++) t += Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]);
  return t / N;
};

/** compare one drawn polyline group with one reference polyline group */
function pair(u: Point[], r: Point[]): PairCost {
  const a = resample(u),
    b = resample(r);
  const f = dist(a, b),
    bk = dist(a.slice().reverse(), b);
  return bk + REV < f ? { c: bk + REV, rev: true } : { c: f, rev: false };
}

/** DP alignment allowing a drawn stroke to cover up to 3 consecutive reference strokes and vice versa */
function align(U: Stroke[], R: Stroke[]): Omit<Alignment, 's'> | null {
  const n = U.length,
    m = R.length,
    INF = 1e9;
  const dp = Array.from({ length: n + 1 }, () => Array<number>(m + 1).fill(INF));
  const bt = Array.from({ length: n + 1 }, () => Array<Group | null>(m + 1).fill(null));
  dp[0][0] = 0;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= m; j++) {
      if (dp[i][j] >= INF) continue;
      for (const [a, b] of [
        [1, 1],
        [1, 2],
        [1, 3],
        [2, 1],
        [3, 1],
      ]) {
        if (i + a > n || j + b > m) continue;
        const p = pair(cat(U.slice(i, i + a)), cat(R.slice(j, j + b)));
        const c = dp[i][j] + p.c * Math.max(a, b) + MERGE * (a + b - 2);
        if (c < dp[i + a][j + b]) {
          dp[i + a][j + b] = c;
          bt[i + a][j + b] = { i, j, a, b, p };
        }
      }
    }
  if (dp[n][m] >= INF) return null;
  const groups: Group[] = [];
  let i = n,
    j = m;
  while (i || j) {
    const s = bt[i][j]!;
    groups.unshift(s);
    i = s.i;
    j = s.j;
  }
  return {
    cost: dp[n][m] / m,
    max: Math.max(...groups.map((g) => g.p.c)),
    groups,
    rev: groups.some((g) => g.p.rev),
    merged: groups.some((g) => g.a > 1 || g.b > 1),
  };
}

/** Tell a dakuten (two short ticks) from a handakuten (small loop) by looking at the last strokes. */
function diacritic(S: Stroke[]): 'maru' | 'ten' | null {
  if (S.length < 2) return null;
  let X0 = 1e9,
    Y0 = 1e9,
    X1 = -1e9,
    Y1 = -1e9;
  for (const s of S)
    for (const [x, y] of s) {
      X0 = Math.min(X0, x);
      Y0 = Math.min(Y0, y);
      X1 = Math.max(X1, x);
      Y1 = Math.max(Y1, y);
    }
  const D = Math.hypot(X1 - X0, Y1 - Y0) || 1;
  const info = (s: Stroke) => {
    let L = 0,
      x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9;
    s.forEach(([x, y], i) => {
      if (i) L += Math.hypot(x - s[i - 1][0], y - s[i - 1][1]);
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    });
    const ch = Math.hypot(s[s.length - 1][0] - s[0][0], s[s.length - 1][1] - s[0][1]);
    return { len: L, ch, d: Math.hypot(x1 - x0, y1 - y0) / D, str: L ? ch / L : 1 };
  };
  const a = info(S[S.length - 1]);
  if (a.d < 0.4 && a.len > 0 && a.ch < 0.35 * a.len) return 'maru';
  const b = info(S[S.length - 2]);
  if (a.d < 0.35 && b.d < 0.35 && a.str > 0.7 && b.str > 0.7) return 'ten';
  return null;
}

export function createGrader(KVG: KvgData) {
  /** reference strokes as [x,y] points in KanjiVG's 0..109 box; combos are built from two kana */
  const refRaw = (ch: string): Stroke[] | null => {
    if (KVG[ch])
      return KVG[ch].map((s) => {
        const o: Point[] = [];
        for (let i = 0; i < s.length; i += 2) o.push([s[i], s[i + 1]]);
        return o;
      });
    if (ch.length === 2) {
      const out: Stroke[] = [];
      [...ch].forEach((c, k) => {
        const r = refRaw(c);
        if (!r) return;
        const ox = k ? 54.5 : 6.5;
        r.forEach((s) => out.push(s.map(([x, y]) => [x * 0.44 + ox, y * 0.44 + 30.5])));
      });
      return out.length ? out : null;
    }
    return null;
  };

  const refCache: Record<string, Stroke[] | null> = {};
  const ref = (ch: string) => (ch in refCache ? refCache[ch] : (refCache[ch] = ((r) => r && normalize(r))(refRaw(ch))));

  const score = (U: Stroke[], ch: string): Alignment | null => {
    const R = ref(ch);
    if (!R) return null;
    const a = align(U, R);
    return a && { ...a, s: 0.6 * a.cost + 0.4 * a.max };
  };

  /**
   * @param user drawn strokes in 0..1 pad coordinates
   * @param target the kana that was asked for
   * @param candidates every kana it could be confused with
   */
  function grade(user: Stroke[], target: string, candidates: string[], T = 0.16, M = 1.05): GradeResult {
    const mk = diacritic(user.filter((s) => s.length > 1));
    if (mk === 'maru') candidates = candidates.filter((c) => !isDak(c));
    if (mk === 'ten') candidates = candidates.filter((c) => !isHan(c));
    const U = normalize(
      user.filter((s) => s.length).map((s) => (s.length === 1 ? [s[0], [s[0][0] + 0.002, s[0][1] + 0.002]] : s)),
    );
    if (!U.length) return { ok: false, blank: true };
    const t = score(U, target);
    let best: Alignment | null = null,
      bestCh: string | null = null,
      small: boolean | null = null;
    if (target.length === 2) {
      // combos: the big kana is checked with the whole shape, the small ゃゅょ on its own
      const nb = refRaw(target[0])!.length,
        g = t && t.groups.find((g) => g.j >= nb);
      if (t && g && g.i > 0 && t.groups.every((x) => x.j >= nb || x.j + x.b <= nb)) {
        const Us = normalize(U.slice(g.i)),
          mine = score(Us, target[1])!.s;
        const smallKana = [...'ゃゅょャュョ'].filter(
          (c) => c !== target[1] && /[ゃゅょ]/.test(c) === /[ゃゅょ]/.test(target[1]),
        );
        small = smallKana.every((c) => mine <= score(Us, c)!.s * M);
      } else small = false;
    }
    for (const c of candidates) {
      if (twin(c, target) || (target.length === 2 && c.length === 2 && c[0] === target[0])) continue;
      const r = score(U, c);
      if (r && (!best || r.s < best.s)) {
        best = r;
        bestCh = c;
      }
    }
    if (!t) return { ok: false, looks: bestCh };
    const ok = t.s <= T && (!best || t.s <= best.s * M) && small !== false;
    if (isHan(target) && mk === 'ten')
      return { ok: false, score: t.s, looks: String.fromCharCode(target.charCodeAt(0) - 1), notes: [] };
    if (isDak(target) && mk === 'maru')
      return { ok: false, score: t.s, looks: String.fromCharCode(target.charCodeAt(0) + 1), notes: [] };
    const notes: string[] = [];
    const usual = ref(target)!.length;
    if (ok && t.rev) notes.push('a stroke went the other way');
    if (ok && U.length !== usual) notes.push(`you used ${U.length} strokes, usual is ${usual}`);
    return { ok, score: t.s, looks: !ok && best && best.s < t.s ? bestCh : null, notes };
  }

  return { grade, ref, refRaw, score };
}
