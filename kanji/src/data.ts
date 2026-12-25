import type { KanjiInfo, Stroke } from './types';

/** every jōyō kanji, by school grade and then by how common it is */
export let allKanji: KanjiInfo[] = [];
const positions = new Map<string, number>();
const strokesByKanji = new Map<string, Stroke[]>();

export function kanjiInfo(kanji: string): KanjiInfo {
  return allKanji[positions.get(kanji)!];
}

export function isKnownCharacter(character: string): boolean {
  return positions.has(character);
}

/** Position in the data files; the audio packs are cut along the same order. */
export function kanjiPosition(kanji: string): number {
  return positions.get(kanji) ?? -1;
}

/** Reference strokes in KanjiVG's 0..109 box. */
export function referenceStrokes(kanji: string): Stroke[] {
  return strokesByKanji.get(kanji) ?? [];
}

export function kanjiWithStrokes(): Iterable<[string, Stroke[]]> {
  return strokesByKanji;
}

/** The build puts the data files inside the page, so it also works when opened straight from a folder. */
function embeddedJson<Content>(id: string): Content | null {
  const element = globalThis.document?.getElementById(id);
  return element?.textContent ? (JSON.parse(element.textContent) as Content) : null;
}

/** Download a file, reporting how many bytes have arrived. */
async function fetchJson<Content>(path: string, onBytes: (bytes: number) => void): Promise<Content> {
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  if (!response.body) return (await response.json()) as Content;
  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.byteLength);
  }
  return JSON.parse(await new Blob(chunks).text()) as Content;
}

/** uncompressed size of kanji.json and strokes.json, for the loading bar */
const TOTAL_BYTES = 3_437_000;

export async function loadKanji(onProgress: (fraction: number) => void): Promise<void> {
  let received = 0;
  const count = (bytes: number) => {
    received += bytes;
    onProgress(Math.min(1, received / TOTAL_BYTES));
  };
  const [infos, strokeRows] = await Promise.all([
    embeddedJson<KanjiInfo[]>('kanjiData') ?? fetchJson<KanjiInfo[]>('data/kanji.json', count),
    embeddedJson<[string, number[][]][]>('strokeData') ?? fetchJson<[string, number[][]][]>('data/strokes.json', count),
  ]);
  allKanji = infos;
  infos.forEach((info, position) => positions.set(info.kanji, position));
  for (const [kanji, strokes] of strokeRows) {
    strokesByKanji.set(
      kanji,
      strokes.map((coordinates) => {
        const points: Stroke = [];
        for (let index = 0; index < coordinates.length; index += 2) {
          points.push([coordinates[index], coordinates[index + 1]]);
        }
        return points;
      }),
    );
  }
}

export interface DictionaryEntry {
  /** dictionary form, written the way the sentence writes it */
  word: string;
  /** empty when the word is in kana */
  reading: string;
  /** the usual kanji for a word the sentence has in kana */
  withKanji: string;
  senses: { kind: string; meanings: string[]; note: string }[];
  /** what the word means in the sentences that use it, when it has several meanings */
  meaningsHere: string[];
}
type RawEntry = [
  word: string,
  reading: string,
  withKanji: string,
  senses: [string, string[], string][],
  meaningsHere: string[],
];

let dictionary: Promise<RawEntry[]> | null = null;
let rawEntries: RawEntry[] = [];

/** Get the dictionary for the words in the sentences. It is only needed on a kanji's own page. */
export async function loadDictionary(): Promise<void> {
  dictionary ??= (async () =>
    embeddedJson<RawEntry[]>('dictionaryData') ?? (await fetchJson<RawEntry[]>('data/dictionary.json', () => {})))();
  try {
    rawEntries = await dictionary;
  } catch (error) {
    // so that the next tap tries again
    dictionary = null;
    throw error;
  }
}

export function dictionaryEntry(index: number): DictionaryEntry {
  const [word, reading, withKanji, senses, meaningsHere] = rawEntries[index];
  return {
    word,
    reading,
    withKanji,
    senses: senses.map(([kind, meanings, note]) => ({ kind, meanings, note })),
    meaningsHere,
  };
}

export function gradeName(grade: number): string {
  if (grade <= 6) return `Grade ${grade}`;
  return grade === 10 ? 'High school' : `Junior high ${grade - 6}`;
}
