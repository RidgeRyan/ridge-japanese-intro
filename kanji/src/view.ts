import { query, queryAll } from './dom';
import { clearPages, layoutPages, openPages } from './pages';
import { stopSpeaking } from './speech';

export type View = 'today' | 'study' | 'quiz' | 'results' | 'browse' | 'settings' | 'updates';

/** which tab is lit for each view */
const TAB_OF: Record<View, string> = {
  today: 'today',
  study: 'today',
  quiz: 'today',
  results: 'today',
  browse: 'browse',
  settings: 'settings',
  updates: 'updates',
};

let currentView: View = 'today';
const renderers = new Map<View, () => void>();

/** the last page shown under the Today tab */
let todayView: View = 'today';

export function lastTodayView(): View {
  return todayView;
}

export function getView(): View {
  return currentView;
}

export function onShow(view: View, render: () => void): void {
  renderers.set(view, render);
}

/** Draw the current view again, e.g. after progress changes in another tab. */
export function refresh(): void {
  renderers.get(currentView)?.();
  layoutPages();
}

export function show(view: View, tab: string = TAB_OF[view], startPage = 0): void {
  stopSpeaking();
  clearPages();
  currentView = view;
  if (TAB_OF[view] === 'today') todayView = view;
  document.body.dataset.view = view;
  for (const section of queryAll('main > section')) section.hidden = section.id !== `${view}View`;
  for (const button of queryAll('nav button')) button.setAttribute('aria-selected', String(button.dataset.tab === tab));
  scrollTo(0, 0);
  renderers.get(view)?.();
  openPages(query(`#${view}View`), startPage);
}
