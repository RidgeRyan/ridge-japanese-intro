/** Guides behind the drawing pad: a faint kanji, or its strokes in order, still or animated. */
import { referenceStrokes } from './data';
import { query } from './dom';
import type { GuideMode } from './store';
import type { Stroke } from './types';

/** SVG path through a stroke's points, smoothed with quadratic curves. */
function strokePath(stroke: Stroke): string {
  let path = `M${stroke[0][0]} ${stroke[0][1]}`;
  for (let index = 1; index < stroke.length - 1; index++) {
    const middleX = (stroke[index][0] + stroke[index + 1][0]) / 2;
    const middleY = (stroke[index][1] + stroke[index + 1][1]) / 2;
    path += `Q${stroke[index][0]} ${stroke[index][1]} ${middleX} ${middleY}`;
  }
  const last = stroke[stroke.length - 1];
  return path + `L${last[0]} ${last[1]}`;
}

function strokeLength(stroke: Stroke): number {
  let length = 0;
  for (let index = 1; index < stroke.length; index++) {
    length += Math.hypot(stroke[index][0] - stroke[index - 1][0], stroke[index][1] - stroke[index - 1][1]);
  }
  return length;
}

/** The kanji as plain strokes, for the faint guide and the little pictures on the results page. */
export function strokesSvg(kanji: string): string {
  const paths = referenceStrokes(kanji).map((stroke) => `<path d="${strokePath(stroke)}"/>`);
  return `<svg class="strokes" viewBox="0 0 109 109" aria-hidden="true">${paths.join('')}</svg>`;
}

export function drawGuide(kanji: string, mode: GuideMode): void {
  const guide = query('#studyGuide');
  guide.setAttribute('class', `guide ${mode}`);
  const strokes = mode === 'none' ? [] : referenceStrokes(kanji);
  // busy kanji get smaller numbers so they don't cover the strokes
  const dotScale = strokes.length > 16 ? 0.62 : strokes.length > 9 ? 0.78 : 1;
  let delay = 0.2;
  guide.innerHTML = strokes
    .map((stroke, index) => {
      const duration = Math.max(0.2, strokeLength(stroke) / 110);
      const timing = `--delay:${delay.toFixed(2)}s;--duration:${duration.toFixed(2)}s`;
      delay += duration + 0.18;
      const line = `<path pathLength="1" d="${strokePath(stroke)}" style="${timing}"/>`;
      if (mode === 'kanji') return line;
      const [startX, startY] = stroke[0];
      return (
        line +
        `<g style="${timing}"><circle cx="${startX}" cy="${startY}" r="${4 * dotScale}"/>` +
        `<text x="${startX}" y="${startY}" style="font-size:${5.4 * dotScale}px">${index + 1}</text></g>`
      );
    })
    .join('');
}
