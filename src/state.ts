import { $ } from './dom';
import type { State, View } from './types';

/** All app state that changes while it runs. */
export const S: State = {
  view: 'setup',
  cfg: null,
  quiz: null,
  res: null,
  prac: { sc: 'h', i: 0, gm: 1 },
};

const VIEW_IDS: Record<View, string> = {
  setup: '#vSetup',
  quiz: '#vQuiz',
  res: '#vRes',
  prac: '#vPrac',
  log: '#vLog',
};

/** Each page registers how to draw itself, which keeps the page modules from importing each other. */
const renderers: Partial<Record<View, () => void>> = {};
export const onShow = (view: View, render: () => void): void => {
  renderers[view] = render;
};

export function show(view: View): void {
  S.view = view;
  // these classes switch the fixed-height layouts in styles.css
  document.body.classList.toggle('fit', view === 'quiz');
  document.body.classList.toggle('menu', view === 'setup');
  document.body.classList.toggle('pr', view === 'prac');
  for (const [v, id] of Object.entries(VIEW_IDS)) $(id).classList.toggle('hide', v !== view);

  $('#tabQuiz').setAttribute('aria-selected', String(view !== 'prac' && view !== 'log'));
  $('#tabPrac').setAttribute('aria-selected', String(view === 'prac'));
  $('#tabLog').setAttribute('aria-selected', String(view === 'log'));
  renderers[view]?.();
}
