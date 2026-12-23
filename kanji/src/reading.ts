/** Checks a typed reading, in kana or in any common romaji spelling. */

const ROWS: [string, string][] = [
  ['', 'あいうえお'],
  ['k', 'かきくけこ'],
  ['s', 'さしすせそ'],
  ['t', 'たちつてと'],
  ['n', 'なにぬねの'],
  ['h', 'はひふへほ'],
  ['m', 'まみむめも'],
  ['r', 'らりるれろ'],
  ['g', 'がぎぐげご'],
  ['z', 'ざじずぜぞ'],
  ['d', 'だぢづでど'],
  ['b', 'ばびぶべぼ'],
  ['p', 'ぱぴぷぺぽ'],
];
/** one spelling per sound: si, ti, tu, hu, zi (じ and ぢ sound the same, and so do ず and づ) */
const SPELLING: Record<string, string> = { や: 'ya', ゆ: 'yu', よ: 'yo', わ: 'wa', を: 'o', ゔ: 'vu', ー: '-' };
for (const [consonant, kanaRow] of ROWS) {
  [...kanaRow].forEach((kana, index) => (SPELLING[kana] = consonant + 'aiueo'[index]));
}
SPELLING['ぢ'] = 'zi';
SPELLING['づ'] = 'zu';
const SMALL: Record<string, string> = { ゃ: 'ya', ゅ: 'yu', ょ: 'yo', ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o' };

export function toHiragana(text: string): string {
  return text.replace(/[ァ-ヶ]/g, (character) => String.fromCharCode(character.charCodeAt(0) - 0x60));
}

/** Every romaji spelling of a reading, in the one-spelling-per-sound form. ん can be n or nn. */
function romajiSpellings(reading: string): string[] {
  let spellings = [''];
  const append = (...endings: string[]) => {
    spellings = spellings.flatMap((start) => endings.map((ending) => start + ending));
  };
  const characters = [...toHiragana(reading)];
  let doubled = false;
  characters.forEach((character, index) => {
    if (character === 'っ') {
      doubled = true;
    } else if (character === 'ん') {
      append('n', 'nn');
    } else if (character in SMALL && index > 0) {
      // きゃ: drop the i of ki, then add ya
      spellings = spellings.map((spelling) => spelling.replace(/[iueo]$/, ''));
      append(SMALL[character]);
    } else {
      const sound = SPELLING[character] ?? character;
      append(doubled ? sound[0] + sound : sound);
      doubled = false;
    }
  });
  return spellings;
}

/** Bring typed romaji to the same one-spelling-per-sound form. */
function simplifyRomaji(typed: string): string {
  return typed
    .replace(/tch/g, 'tty')
    .replace(/cch/g, 'tty')
    .replace(/ssh/g, 'ssy')
    .replace(/sh|ch|j/g, (sound) => ({ sh: 'sy', ch: 'ty', j: 'zy' })[sound]!)
    .replace(/yy/g, 'y')
    .replace(/(sy|ty|zy)i/g, (sound) => sound[0] + 'i')
    .replace(/dzu|du/g, 'zu')
    .replace(/di/g, 'zi')
    .replace(/dy/g, 'zy')
    .replace(/ts/g, 't')
    .replace(/f/g, 'h')
    .replace(/m(?=[bp])/g, 'n')
    .replace(/wo/g, 'o');
}

export function readingMatches(typed: string, readings: string[]): boolean {
  const cleaned = typed
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s'’.·]/g, '');
  if (!cleaned) return false;
  if (/[ぁ-ヿ]/.test(cleaned)) return readings.some((reading) => toHiragana(reading) === toHiragana(cleaned));
  // ō can stand for おう or おお
  const longVowels = (longO: string) =>
    cleaned.replace(/[āīūēō]/g, (vowel) => ({ ā: 'aa', ī: 'ii', ū: 'uu', ē: 'ei', ō: longO })[vowel]!);
  const attempts = [longVowels('ou'), longVowels('oo')].map(simplifyRomaji);
  return readings.some((reading) => romajiSpellings(reading).some((spelling) => attempts.includes(spelling)));
}
