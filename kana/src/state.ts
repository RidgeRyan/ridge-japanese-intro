import { query } from './dom';
import { clearPages, openPages } from './pages';
import type { State, View } from './types';

/** All app state that changes while it runs. */
export const state: State = {
  view: 'setup',
  settings: null,
  quiz: null,
  results: null,
  practice: { script: 'hiragana', index: 0, guideMode: 1 },
};

const VIEW_ELEMENTS: Record<View, string> = {
  setup: '#vSetup',
  quiz: '#vQuiz',
  results: '#vRes',
  practice: '#vPrac',
  updates: '#vLog',
};

/** Each page registers how to draw itself, which keeps the page modules from importing each other. */
const renderers: Partial<Record<View, () => void>> = {};

export function onShow(view: View, render: () => void): void {
  renderers[view] = render;
}

export function show(view: View): void {
  state.view = view;
  clearPages();
  // these classes switch the fixed-height layouts in styles.css
  document.body.classList.toggle('fit', view === 'quiz');
  document.body.classList.toggle('menu', view === 'setup');
  document.body.classList.toggle('pr', view === 'practice');
  for (const [name, selector] of Object.entries(VIEW_ELEMENTS)) {
    query(selector).classList.toggle('hide', name !== view);
  }
  query('#tabQuiz').setAttribute('aria-selected', String(view !== 'practice' && view !== 'updates'));
  query('#tabPrac').setAttribute('aria-selected', String(view === 'practice'));
  query('#tabLog').setAttribute('aria-selected', String(view === 'updates'));
  renderers[view]?.();
  openPages(query(VIEW_ELEMENTS[view]));
}
