import { query } from './dom';
import { KEYS, store } from './store';
import type { Point, Stroke } from './types';

/** Brush widths as a fraction of the canvas width. */
const BRUSH_WIDTHS = { thin: 0.022, medium: 0.04, thick: 0.065 } as const;
type BrushSize = keyof typeof BRUSH_WIDTHS;
/** size of the dot on the brush button */
const BRUSH_DOTS: Record<BrushSize, string> = { thin: '5px', medium: '9px', thick: '15px' };
const BRUSH_ORDER: BrushSize[] = ['thin', 'medium', 'thick'];

let brush: BrushSize = store.get<BrushSize>(KEYS.brush, 'medium');
if (!(brush in BRUSH_WIDTHS)) brush = 'medium';

/** Draw strokes onto a canvas, in the canvas's CSS text colour. */
export function paint(canvas: HTMLCanvasElement, strokes: Stroke[]): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);
  context.strokeStyle = context.fillStyle = getComputedStyle(canvas).color;
  // the small result thumbnails always use the medium brush
  const baseWidth = width * BRUSH_WIDTHS[canvas.closest('.mini') ? 'medium' : brush];
  context.lineWidth = baseWidth;
  context.lineCap = context.lineJoin = 'round';

  for (const stroke of strokes) {
    if (stroke.length < 2) {
      // a tap: draw a dot
      context.beginPath();
      context.arc(stroke[0][0] * width, stroke[0][1] * height, baseWidth / 2, 0, 2 * Math.PI);
      context.fill();
    } else if (stroke[0].length > 2) {
      paintWithPressure(context, stroke, width, height, baseWidth);
    } else {
      // smooth the polyline with quadratic curves through the midpoints
      context.beginPath();
      context.moveTo(stroke[0][0] * width, stroke[0][1] * height);
      for (let index = 1; index < stroke.length - 1; index++) {
        const midX = (stroke[index][0] + stroke[index + 1][0]) / 2;
        const midY = (stroke[index][1] + stroke[index + 1][1]) / 2;
        context.quadraticCurveTo(stroke[index][0] * width, stroke[index][1] * height, midX * width, midY * height);
      }
      const last = stroke[stroke.length - 1];
      context.lineTo(last[0] * width, last[1] * height);
      context.stroke();
    }
  }
}

/** Pen strokes: vary the width along the stroke (pressure 0.5 draws the normal width). */
function paintWithPressure(
  context: CanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number,
  baseWidth: number,
): void {
  const pressureAt = (point: Point) => point[2] ?? 0.5;
  // light smoothing so the width doesn't flicker between samples
  const smoothed = stroke.map((point, index) => {
    const before = stroke[Math.max(0, index - 2)];
    const after = stroke[Math.min(stroke.length - 1, index + 2)];
    return (pressureAt(before) + pressureAt(point) * 2 + pressureAt(after)) / 4;
  });
  const widthFor = (pressure: number) => baseWidth * Math.min(1.7, Math.max(0.3, 0.25 + 1.5 * pressure));
  let fromX = stroke[0][0];
  let fromY = stroke[0][1];
  for (let index = 1; index < stroke.length; index++) {
    const isLast = index === stroke.length - 1;
    const toX = isLast ? stroke[index][0] : (stroke[index][0] + stroke[index + 1][0]) / 2;
    const toY = isLast ? stroke[index][1] : (stroke[index][1] + stroke[index + 1][1]) / 2;
    context.beginPath();
    context.moveTo(fromX * width, fromY * height);
    context.quadraticCurveTo(stroke[index][0] * width, stroke[index][1] * height, toX * width, toY * height);
    context.lineWidth = widthFor(smoothed[index]);
    context.stroke();
    fromX = toX;
    fromY = toY;
  }
  context.lineWidth = baseWidth;
}

export interface Pad {
  strokes: Stroke[];
  draw(): void;
  set(strokes: Stroke[] | null): void;
  undo(): void;
  clear(): void;
}

const allPads: Pad[] = [];

/** A drawing pad on a canvas. onChange runs after each stroke, undo and clear. */
export function createPad(canvas: HTMLCanvasElement, onChange?: (strokes: Stroke[]) => void): Pad {
  let currentStroke: Stroke | null = null;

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
  const pointOf = (event: PointerEvent): Point => {
    const box = canvas.getBoundingClientRect();
    const point = [
      +((event.clientX - box.left) / box.width).toFixed(4),
      +((event.clientY - box.top) / box.height).toFixed(4),
    ];
    if (event.pointerType === 'pen' && event.pressure > 0) point.push(+event.pressure.toFixed(3));
    return point;
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button > 0) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    currentStroke = [pointOf(event)];
    pad.strokes.push(currentStroke);
    pad.draw();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!currentStroke) return;
    // coalesced events keep fast strokes smooth
    const coalesced = event.getCoalescedEvents?.() ?? [];
    for (const sample of coalesced.length ? coalesced : [event]) currentStroke.push(pointOf(sample));
    pad.draw();
  });
  const endStroke = () => {
    if (!currentStroke) return;
    currentStroke = null;
    onChange?.(pad.strokes);
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  // keep the canvas sharp at its displayed size and redraw when the colour scheme changes
  new ResizeObserver(() => {
    const box = canvas.getBoundingClientRect();
    const pixelRatio = devicePixelRatio || 1;
    if (!box.width) return;
    canvas.width = Math.round(box.width * pixelRatio);
    canvas.height = Math.round(box.height * pixelRatio);
    pad.draw();
  }).observe(canvas);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', pad.draw);

  allPads.push(pad);
  return pad;
}

function setBrush(size: BrushSize): void {
  brush = size;
  store.set(KEYS.brush, size);
  for (const selector of ['#quizBrush', '#studyBrush']) {
    const button = query(selector);
    button.dataset.tip = 'Brush: ' + size;
    button.setAttribute('aria-label', 'Brush size: ' + size);
    button.style.setProperty('--brush-dot', BRUSH_DOTS[size]);
  }
  for (const pad of allPads) pad.draw();
}

/** The brush buttons cycle thin → medium → thick and are shared by both pads. */
export function initBrush(): void {
  setBrush(brush);
  for (const selector of ['#quizBrush', '#studyBrush']) {
    query(selector).addEventListener('click', () => {
      setBrush(BRUSH_ORDER[(BRUSH_ORDER.indexOf(brush) + 1) % BRUSH_ORDER.length]);
    });
  }
}
