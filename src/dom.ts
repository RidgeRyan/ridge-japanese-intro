/** querySelector for elements that are always on the page (every id used here is in index.html). */
export function query<ElementType extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document,
): ElementType {
  return root.querySelector(selector) as ElementType;
}

export function queryAll<ElementType extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document,
): ElementType[] {
  return Array.from(root.querySelectorAll<ElementType>(selector));
}

/** Escape text for use inside HTML. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => '&#' + character.charCodeAt(0) + ';');
}

export function prefersReducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const SPEAKER_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z"/></svg>';
