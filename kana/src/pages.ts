/**
 * On phones, splits a screen that is too long into pages, with a bar at the bottom to turn them.
 * Kept identical in Ridge's Kana Check and Ridge's Kanji Check.
 */
import { query, queryAll } from './dom';

const PHONE = matchMedia('(max-width: 760px)');
/** space kept free above the bars at the bottom, in pixels */
const GAP = 12;
/** shortest sideways swipe that turns the page, in pixels */
const SWIPE_DISTANCE = 60;
/** a swipe that starts this close to the edge is the phone's own back gesture */
const SCREEN_EDGE = 24;

/** page selector → selector of the parts that must not be cut in two */
const partSelectors = new Map<HTMLElement, string>();

let section: HTMLElement | null = null;
let pages: HTMLElement[][] = [];
let currentPage = 0;

const bar = document.createElement('div');
bar.id = 'pageBar';
bar.setAttribute('role', 'navigation');
bar.setAttribute('aria-label', 'Pages');
bar.hidden = true;
bar.innerHTML =
  '<button type="button" aria-label="Previous page">‹</button><p aria-live="polite"><b></b><span></span></p>' +
  '<button type="button" aria-label="Next page">›</button>';
const [previousButton, nextButton] = queryAll<HTMLButtonElement>('button', bar);

function allParts(): HTMLElement[] {
  if (!section) return [];
  return queryAll(partSelectors.get(section)!, section).filter((part) => !part.hidden);
}

/** The frame around a part, such as one day of the change log. */
function frameOf(part: HTMLElement): HTMLElement | null {
  const frame = part.parentElement!.closest<HTMLElement>('section, article');
  return frame === section ? null : frame;
}

/** Show only these parts, and hide the frames left empty. */
function showParts(shown: HTMLElement[]): void {
  const parts = allParts();
  const wrappers = new Set<HTMLElement>();
  for (const part of parts) {
    part.classList.toggle('offPage', !shown.includes(part));
    for (let parent = part.parentElement!; parent !== section; parent = parent.parentElement!) wrappers.add(parent);
  }
  for (const wrapper of wrappers) {
    const isEmpty = !shown.some((part) => wrapper.contains(part));
    wrapper.classList.toggle('offPage', isEmpty && !('keepOnPages' in wrapper.dataset));
  }
}

/** Whether these parts end above the bars at the bottom without scrolling. */
function fits(parts: HTMLElement[]): boolean {
  showParts(parts);
  const last = parts[parts.length - 1];
  const bottomBars = [query('footer'), bar, ...queryAll('[data-bottom-bar]', section!)];
  const barsHeight = bottomBars.reduce((sum, element) => sum + element.offsetHeight, 0);
  const bottom = Math.max(...parts.map((part) => part.getBoundingClientRect().bottom), endOfFrame(last));
  return bottom + scrollY <= document.documentElement.clientHeight - barsHeight - GAP;
}

function endOfFrame(part: HTMLElement): number {
  return frameOf(part)?.getBoundingClientRect().bottom ?? 0;
}

function splitIntoPages(parts: HTMLElement[]): HTMLElement[][] {
  const frames: HTMLElement[][] = [];
  for (const part of parts) {
    const group = frames[frames.length - 1];
    if (group && frameOf(part) && frameOf(group[0]) === frameOf(part)) group.push(part);
    else frames.push([part]);
  }
  const split: HTMLElement[][] = [[]];
  const page = () => split[split.length - 1];
  for (const group of frames) {
    // a frame that would be cut starts on a new page if that keeps it whole
    if (page().length && !fits([...page(), ...group]) && fits(group)) split.push([]);
    for (const part of group) {
      if (page().length && !fits([...page(), part])) split.push([]);
      page().push(part);
    }
  }
  return split;
}

function titleOf(part: HTMLElement): string {
  const titled = part.closest<HTMLElement>('[data-page-title]');
  if (titled) return titled.dataset.pageTitle!;
  return (frameOf(part) ?? part).querySelector('h2, h3')?.textContent ?? '';
}

function renderPage(): void {
  const parts = pages[currentPage];
  showParts(parts);
  query('b', bar).textContent = titleOf(parts[0]);
  query('span', bar).textContent = `${currentPage + 1} of ${pages.length}`;
  previousButton.disabled = currentPage === 0;
  nextButton.disabled = currentPage === pages.length - 1;
}

/** Take the pages apart, before a screen is drawn again or left. */
export function clearPages(): void {
  for (const element of queryAll('.offPage')) element.classList.remove('offPage');
  document.body.classList.remove('isPaged');
  bar.hidden = true;
  pages = [];
}

/** Split the open screen again, e.g. after its content changed. It stays on the same page if there still is one. */
export function layoutPages(): void {
  clearPages();
  if (!section || !PHONE.matches) return;
  const parts = allParts();
  if (parts.length < 2 || fits(parts)) return;
  bar.hidden = false;
  document.body.classList.add('isPaged');
  pages = splitIntoPages(parts);
  currentPage = Math.min(currentPage, pages.length - 1);
  renderPage();
}

/** Start paging a screen that was just opened. */
export function openPages(opened: HTMLElement, startPage = 0): void {
  section = partSelectors.has(opened) ? opened : null;
  currentPage = startPage;
  layoutPages();
}

export function pageNumber(): number {
  return currentPage;
}

function turnTo(page: number): void {
  if (page < 0 || page >= pages.length || page === currentPage) return;
  currentPage = page;
  renderPage();
  scrollTo({ top: 0, behavior: 'instant' });
  document.dispatchEvent(new Event('pageturn'));
}

/** Turn to the page with an element. Returns false when the screen has no pages, so the caller can scroll instead. */
export function revealOnPage(element: HTMLElement): boolean {
  const page = pages.findIndex((parts) => parts.some((part) => part.contains(element) || element.contains(part)));
  if (page < 0) return false;
  turnTo(page);
  return true;
}

function listenForSwipes(): void {
  let start: Touch | null = null;
  const main = query('main');
  main.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.touches[0];
      const isElsewhere = (event.target as Element).closest('.pad, input, select, [data-no-swipe]');
      const isAtEdge = touch.clientX < SCREEN_EDGE || touch.clientX > innerWidth - SCREEN_EDGE;
      start = event.touches.length === 1 && !isElsewhere && !isAtEdge ? touch : null;
    },
    { passive: true },
  );
  main.addEventListener(
    'touchend',
    (event) => {
      if (!start) return;
      const end = event.changedTouches[0];
      const across = end.clientX - start.clientX;
      const down = end.clientY - start.clientY;
      start = null;
      if (Math.abs(across) < SWIPE_DISTANCE || Math.abs(across) < 2 * Math.abs(down)) return;
      turnTo(currentPage + (across < 0 ? 1 : -1));
    },
    { passive: true },
  );
}

/** Say which screens can be split: the selector of each one, and of its parts. */
export function initPages(screens: Record<string, string>): void {
  for (const [selector, parts] of Object.entries(screens)) partSelectors.set(query(selector), parts);
  query('footer').before(bar);
  previousButton.addEventListener('click', () => turnTo(currentPage - 1));
  nextButton.addEventListener('click', () => turnTo(currentPage + 1));
  listenForSwipes();
  let width = 0;
  let height = 0;
  addEventListener('resize', () => {
    const { clientWidth, clientHeight } = document.documentElement;
    if (clientWidth === width && clientHeight === height) return;
    width = clientWidth;
    height = clientHeight;
    layoutPages();
  });
  // text changes size once its font has loaded
  void document.fonts?.ready.then(layoutPages);
}
