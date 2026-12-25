import { query, queryAll } from '../dom';
import { revealOnPage } from '../pages';
import { show } from '../state';

/** the most of a day's list that shows before "Show more", in pixels (matches max-height in styles.css) */
const SHORT_HEIGHT = 270;
/** a list only slightly taller than that is shown whole, since a button would save no room */
const SPARE_HEIGHT = 60;

function setOpen(day: HTMLElement, isOpen: boolean): void {
  day.classList.toggle('isOpen', isOpen);
  const button = query('.showMore', day);
  button.textContent = isOpen ? 'Show less' : 'Show more';
  button.setAttribute('aria-expanded', String(isOpen));
}

/** Give a day its "Show more" button, which only shows while the list is long. */
function addShowMore(day: HTMLElement): void {
  const list = query('ul', day);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'showMore';
  day.append(button);
  setOpen(day, false);
  button.addEventListener('click', () => {
    const willOpen = !day.classList.contains('isOpen');
    setOpen(day, willOpen);
    // closing a long day from its end would leave the reader far below it
    if (!willOpen) day.scrollIntoView({ block: 'nearest' });
  });
  new ResizeObserver(() => {
    // the height is zero while another page is showing
    if (list.scrollHeight) day.classList.toggle('isLong', list.scrollHeight > SHORT_HEIGHT + SPARE_HEIGHT);
  }).observe(list);
}

function contentsEntry(day: HTMLElement): HTMLLIElement {
  const date = document.createElement('span');
  date.className = 'date';
  date.textContent = query('h3', day).textContent;
  const changeCount = queryAll('li', day).length;
  const count = document.createElement('span');
  count.className = 'count';
  count.textContent = changeCount === 1 ? '1 change' : `${changeCount} changes`;
  const button = document.createElement('button');
  button.type = 'button';
  button.append(date, count);
  button.addEventListener('click', () => {
    setOpen(day, true);
    if (!revealOnPage(day)) day.scrollIntoView({ block: 'start' });
    day.focus({ preventScroll: true });
  });
  const entry = document.createElement('li');
  entry.append(button);
  return entry;
}

/** Build the change log's table of contents and "Show more" buttons from the days in index.html. */
export function initUpdates(): void {
  const days = queryAll('.changes .day');
  for (const day of days) {
    day.tabIndex = -1;
    addShowMore(day);
  }
  query('.contents ol').append(...days.map(contentsEntry));
  query('[data-credits]').addEventListener('click', (event) => {
    event.preventDefault();
    show('updates');
    if (!revealOnPage(query('#credits'))) query('#credits').scrollIntoView();
    query('#credits').focus({ preventScroll: true });
  });
}
