import { $ } from './dom';
import { store } from './store';
import type { Point, Stroke } from './types';

/** Brush widths as a fraction of the canvas width. */
const BRUSH = { s: 0.022, m: 0.04, l: 0.065 } as const;
type BrushSize = keyof typeof BRUSH;
const BRUSH_NAMES: Record<BrushSize, string> = { s: 'thin', m: 'medium', l: 'thick' };
const BRUSH_DOTS: Record<BrushSize, string> = { s: '5px', m: '9px', l: '15px' };
const BRUSH_ORDER: BrushSize[] = ['s', 'm', 'l'];

let brush: BrushSize = store.get<BrushSize>('kq.brush', 'm');
if (!(brush in BRUSH)) brush = 'm';

/** Draw strokes onto a canvas, in the canvas's CSS text colour. */
export function paint(canvas: HTMLCanvasElement, strokes: Stroke[]): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width,
    h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = ctx.fillStyle = getComputedStyle(canvas).color;
  // the small result thumbnails always use the medium brush
  const base = w * BRUSH[canvas.closest('.mini') ? 'm' : brush];
  ctx.lineWidth = base;
  ctx.lineCap = ctx.lineJoin = 'round';

  for (const s of strokes) {
    if (s.length < 2) {
      ctx.beginPath();
      ctx.arc(s[0][0] * w, s[0][1] * h, base / 2, 0, 7);
      ctx.fill();
    } else if (s[0].length > 2) {
      paintWithPressure(ctx, s, w, h, base);
    } else {
      // smooth the polyline with quadratic curves through the midpoints
      ctx.beginPath();
      ctx.moveTo(s[0][0] * w, s[0][1] * h);
      for (let i = 1; i < s.length - 1; i++) {
        const mx = (s[i][0] + s[i + 1][0]) / 2,
          my = (s[i][1] + s[i + 1][1]) / 2;
        ctx.quadraticCurveTo(s[i][0] * w, s[i][1] * h, mx * w, my * h);
      }
      const last = s[s.length - 1];
      ctx.lineTo(last[0] * w, last[1] * h);
      ctx.stroke();
    }
  }
}

/** Pen strokes: vary the width along the stroke (pressure 0.5 draws the normal width). */
function paintWithPressure(ctx: CanvasRenderingContext2D, s: Stroke, w: number, h: number, base: number): void {
  const pressureAt = (p: Point) => p[2] ?? 0.5;
  // light smoothing so the width doesn't flicker between samples
  const smooth = s.map((p, i) => {
    const before = s[Math.max(0, i - 2)],
      after = s[Math.min(s.length - 1, i + 2)];
    return (pressureAt(before) + pressureAt(p) * 2 + pressureAt(after)) / 4;
  });
  const widthFor = (pr: number) => base * Math.min(1.7, Math.max(0.3, 0.25 + 1.5 * pr));
  let px = s[0][0],
    py = s[0][1];
  for (let i = 1; i < s.length; i++) {
    const isLast = i === s.length - 1;
    const ex = isLast ? s[i][0] : (s[i][0] + s[i + 1][0]) / 2;
    const ey = isLast ? s[i][1] : (s[i][1] + s[i + 1][1]) / 2;
    ctx.beginPath();
    ctx.moveTo(px * w, py * h);
    ctx.quadraticCurveTo(s[i][0] * w, s[i][1] * h, ex * w, ey * h);
    ctx.lineWidth = widthFor(smooth[i]);
    ctx.stroke();
    px = ex;
    py = ey;
  }
  ctx.lineWidth = base;
}

export interface Pad {
  strokes: Stroke[];
  draw(): void;
  set(strokes: Stroke[] | null): void;
  undo(): void;
  clear(): void;
}

const pads: Pad[] = [];

/** A drawing pad on a canvas. onChange runs after each stroke, undo and clear. */
export function createPad(canvas: HTMLCanvasElement, onChange?: (strokes: Stroke[]) => void): Pad {
  let current: Stroke | null = null;

  const pad: Pad = {
    strokes: [],
    draw: () => paint(canvas, pad.strokes),
    set(strokes) {
      pad.strokes = strokes || [];
      pad.draw();
    },
    undo() {
      pad.strokes.pop();
      pad.draw();
      onChange?.(pad.strokes);
    },
    clear() {
      pad.strokes = [];
      pad.draw();
      onChange?.(pad.strokes);
    },
  };

  /** pointer position in 0..1 pad coordinates, plus pressure for pens */
  const pointOf = (e: PointerEvent): Point => {
    const b = canvas.getBoundingClientRect();
    const p = [+((e.clientX - b.left) / b.width).toFixed(4), +((e.clientY - b.top) / b.height).toFixed(4)];
    if (e.pointerType === 'pen' && e.pressure > 0) p.push(+e.pressure.toFixed(3));
    return p;
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    current = [pointOf(e)];
    pad.strokes.push(current);
    pad.draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!current) return;
    const events = e.getCoalescedEvents?.() ?? [];
    for (const ev of events.length ? events : [e]) current.push(pointOf(ev));
    pad.draw();
  });
  const end = () => {
    if (!current) return;
    current = null;
    onChange?.(pad.strokes);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  // keep the canvas sharp at its displayed size and redraw when the theme changes
  new ResizeObserver(() => {
    const b = canvas.getBoundingClientRect(),
      dpr = devicePixelRatio || 1;
    if (!b.width) return;
    canvas.width = Math.round(b.width * dpr);
    canvas.height = Math.round(b.height * dpr);
    pad.draw();
  }).observe(canvas);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', pad.draw);

  pads.push(pad);
  return pad;
}

function setBrush(size: BrushSize): void {
  brush = size;
  store.set('kq.brush', size);
  for (const id of ['#qBrush', '#pBrush']) {
    const button = $(id);
    button.dataset.tip = 'Brush: ' + BRUSH_NAMES[size];
    button.setAttribute('aria-label', 'Brush size: ' + BRUSH_NAMES[size]);
    button.style.setProperty('--bd', BRUSH_DOTS[size]);
  }
  for (const pad of pads) pad.draw();
}

/** The brush buttons cycle thin → medium → thick and are shared by both pads. */
export function initBrush(): void {
  setBrush(brush);
  for (const id of ['#qBrush', '#pBrush']) {
    $(id).addEventListener('click', () => {
      setBrush(BRUSH_ORDER[(BRUSH_ORDER.indexOf(brush) + 1) % BRUSH_ORDER.length]);
    });
  }
}
