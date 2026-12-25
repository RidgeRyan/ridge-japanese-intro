/**
 * On phones, a screen that is too long is scrolled one page at a time: a swipe up or down settles on the next group of
 * frames that fits, and the edges of the frames before and after it stay in sight.
 * Kept identical in Ridge's Kana Check and Ridge's Kanji Check.
 */
import { prefersReducedMotion, query, queryAll } from './dom';

const PHONE = matchMedia('(max-width: 760px)');
/** how much shows of the page before and the page after, with the gap between the frames, in pixels */
const EDGE = 40;
/** a swipe turns the page once the finger has moved this far, in pixels */
export const SWIPE = 40;
/** space kept free below the last page, in pixels */
const GAP = 12;

interface Page {
  parts: HTMLElement[];
  /** where the top of the page is: that of its first part, or of the whole frame that starts there */
  scrollTop: number;
  /** how far down the page goes: more than scrollTop if one part is taller than the screen */
  scrollEnd: number;
}

interface Swipe {
  startX: number;
  startY: number;
  startScroll: number;
  startPage: number;
  /** up or down, rather than a tap or a sideways movement */
  isVertical: boolean;
}

/** screen → selector of the parts that must not be cut in two */
const partSelectors = new Map<HTMLElement, string>();

let section: HTMLElement | null = null;
let pages: Page[] = [];
let currentPage = 0;
let swipe: Swipe | null = null;
let lastSwipeEnd = -Infinity;

/** one dot for each page, beside the content */
const dots = document.createElement('div');
dots.id = 'pageDots';
dots.setAttribute('aria-hidden', 'true');

/** Distance from the top of the document. Unlike getBoundingClientRect, this ignores transforms and scrolling. */
function topOf(element: HTMLElement): number {
  let top = 0;
  for (let box: HTMLElement | null = element; box; box = box.offsetParent as HTMLElement | null) top += box.offsetTop;
  return top;
}

function bottomOf(element: HTMLElement): number {
  return topOf(element) + element.offsetHeight;
}

function heightOf(selector: string, root: ParentNode = document): number {
  return query(selector, root)?.offsetHeight ?? 0;
}

/** The frame around a part, such as one day of the change log. */
function frameOf(part: HTMLElement): HTMLElement | null {
  const frame = part.parentElement!.closest<HTMLElement>('section, article');
  return frame === section ? null : frame;
}

function splitIntoPages(parts: HTMLElement[]): Page[] {
  const pageTop = heightOf('header') + heightOf('[data-page-head]', section!) + EDGE;
  const windowHeight = document.documentElement.clientHeight;
  const bottomBars = heightOf('footer') + heightOf('[data-bottom-bar]', section!);

  const startPage = (part: HTMLElement): Page => {
    const frame = frameOf(part);
    const start = frame && parts.find((other) => frame.contains(other)) === part ? frame : part;
    const scrollTop = Math.max(0, topOf(start) - pageTop);
    return { parts: [], scrollTop, scrollEnd: scrollTop };
  };
  const fits = (page: Page, last: HTMLElement): boolean => {
    const isLast = last === parts[parts.length - 1];
    const bottom = Math.max(...[...page.parts, last].map(bottomOf), bottomOf(frameOf(last) ?? last) * Number(isLast));
    return bottom <= page.scrollTop + windowHeight - bottomBars - (isLast ? GAP : EDGE);
  };

  const split = [startPage(parts[0])];
  for (const part of parts) {
    let page = split[split.length - 1];
    const frame = frameOf(part);
    const isFrameStart = !frame || !page.parts.length || frameOf(page.parts[page.parts.length - 1]) !== frame;
    const frameEnd = frame && isFrameStart ? parts.filter((other) => frame.contains(other)).pop()! : part;
    // a frame that would be cut starts a page if that keeps it whole
    const isCut = !fits(page, frameEnd) && (frameEnd === part || fits(startPage(part), frameEnd));
    if (page.parts.length && (isCut || !fits(page, part))) {
      page = startPage(part);
      split.push(page);
    }
    page.parts.push(part);
  }

  for (const page of split) {
    const bottom = Math.max(...page.parts.map(bottomOf));
    page.scrollEnd = Math.max(page.scrollTop, bottom + GAP + bottomBars - windowHeight);
  }

  // the last page needs room below it to reach the same place as the others
  const last = split[split.length - 1];
  const main = query('main');
  const spare = last.scrollTop + windowHeight - (bottomOf(main) - parseFloat(getComputedStyle(main).paddingBottom));
  document.documentElement.style.setProperty('--page-end', `${Math.max(spare, bottomBars + GAP)}px`);
  return split;
}

/** Bring the frames of the current page forward, and let the others fade back. */
function markPage(): void {
  const { parts: shown } = pages[currentPage];
  for (const [index, { parts }] of pages.entries()) {
    for (const part of parts) {
      const frame = frameOf(part);
      const isFrameShown = !!frame && shown.some((other) => frame.contains(other));
      for (const element of [part, frame]) element?.classList.toggle('isAbove', index < currentPage);
      frame?.classList.toggle('isAway', !isFrameShown);
      part.classList.toggle('isAway', (!frame || isFrameShown) && !shown.includes(part));
    }
  }
  [...dots.children].forEach((dot, index) => dot.classList.toggle('isOn', index === currentPage));
}

/** Go back to ordinary scrolling, before a screen is drawn again or left. */
function clearPages(): void {
  for (const element of queryAll('.isAway, .isAbove')) element.classList.remove('isAway', 'isAbove');
  document.documentElement.classList.remove('isPaged');
  pages = [];
}

/** Split the open screen again, e.g. after its content changed. It stays on the same page if there still is one. */
export function layoutPages(): void {
  clearPages();
  if (!section || !PHONE.matches) return;
  const parts = queryAll(partSelectors.get(section)!, section).filter((part) => !part.hidden);
  if (!parts.length) return;
  document.documentElement.classList.add('isPaged');
  pages = splitIntoPages(parts);
  if (pages.length < 2) {
    clearPages();
    return;
  }
  dots.innerHTML = '<i></i>'.repeat(pages.length);
  currentPage = Math.min(currentPage, pages.length - 1);
  markPage();
  scrollTo({ top: pages[currentPage].scrollTop, behavior: 'instant' });
}

/** Start paging a screen that was just opened. */
export function openPages(opened: HTMLElement, startPage = 0): void {
  section = partSelectors.has(opened) ? opened : null;
  currentPage = startPage;
  layoutPages();
}

export function pageNumber(): number {
  return pages.length ? currentPage : 0;
}

function glideTo(scrollTop: number): void {
  scrollTo({ top: scrollTop, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
}

/** Move to the page with an element. Returns false when the screen has no pages, so the caller can scroll instead. */
export function revealOnPage(element: HTMLElement): boolean {
  const page = pages.find(({ parts }) => parts.some((part) => part.contains(element) || element.contains(part)));
  if (!page) return false;
  glideTo(page.scrollTop);
  return true;
}

/** Mark the page nearest to where the reader has scrolled. */
function followScroll(): void {
  if (!pages.length) return;
  const distances = pages.map((page) => Math.max(page.scrollTop - scrollY, scrollY - page.scrollEnd, 0));
  const nearest = distances.indexOf(Math.min(...distances));
  if (nearest === currentPage) return;
  currentPage = nearest;
  markPage();
}

/** Whether something under the finger uses the movement itself: a drawing pad, a slider or a list that scrolls. */
function takesTouch(target: Element): boolean {
  if (target.closest('.pad, input[type="range"]')) return true;
  for (let box: Element | null = target; box && box !== document.body; box = box.parentElement) {
    const { overflowY } = getComputedStyle(box);
    if (box.scrollHeight > box.clientHeight + 1 && (overflowY === 'auto' || overflowY === 'scroll')) return true;
  }
  return false;
}

function startSwipe(event: TouchEvent): void {
  swipe = null;
  if (!pages.length || event.touches.length > 1 || takesTouch(event.target as Element)) return;
  const { clientX, clientY } = event.touches[0];
  swipe = { startX: clientX, startY: clientY, startScroll: scrollY, startPage: currentPage, isVertical: false };
}

/** The screen follows the finger. */
function moveSwipe(event: TouchEvent): void {
  if (!swipe) return;
  const { clientX, clientY } = event.touches[0];
  const across = Math.abs(clientX - swipe.startX);
  const along = Math.abs(clientY - swipe.startY);
  if (!swipe.isVertical) {
    if (Math.max(across, along) < 8) return;
    if (across > along) {
      swipe = null;
      return;
    }
    swipe.isVertical = true;
  }
  scrollTo({ top: swipe.startScroll + swipe.startY - clientY, behavior: 'instant' });
}

/** Let go: carry on to the next page in that direction, or back if the finger hardly moved. */
function endSwipe(event: TouchEvent): void {
  if (!swipe?.isVertical || !pages.length) return;
  const { startY, startScroll, startPage } = swipe;
  swipe = null;
  lastSwipeEnd = event.timeStamp;
  const moved = startY - event.changedTouches[0].clientY;
  const page = pages[startPage];
  const step = document.documentElement.clientHeight / 2;
  if (event.type === 'touchcancel' || Math.abs(moved) < SWIPE) {
    glideTo(startScroll);
  } else if (moved > 0) {
    if (startScroll < page.scrollEnd - 1) glideTo(Math.min(page.scrollEnd, startScroll + step));
    else glideTo(pages[startPage + 1]?.scrollTop ?? page.scrollEnd);
  } else if (startScroll > page.scrollTop + 1) {
    glideTo(Math.max(page.scrollTop, startScroll - step));
  } else {
    glideTo(pages[startPage - 1]?.scrollTop ?? page.scrollTop);
  }
}

/** Say which screens can be split: the selector of each one, and of its parts. */
export function initPages(screens: Record<string, string>): void {
  for (const [selector, parts] of Object.entries(screens)) partSelectors.set(query(selector), parts);
  query('footer').before(dots);
  addEventListener('scroll', followScroll, { passive: true });
  addEventListener('touchstart', startSwipe, { passive: true });
  addEventListener('touchmove', moveSwipe, { passive: true });
  addEventListener('touchend', endSwipe);
  addEventListener('touchcancel', endSwipe);
  // a tap on the edge of another page goes there, instead of pressing what is under the finger
  query('main').addEventListener(
    'click',
    (event) => {
      const away = (event.target as Element).closest<HTMLElement>('.isAway');
      const isSwipe = event.timeStamp - lastSwipeEnd < 100;
      if (!away && !isSwipe) return;
      event.preventDefault();
      event.stopPropagation();
      if (away && !isSwipe) revealOnPage(away);
    },
    { capture: true },
  );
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
