import type { Kana, KanaSet, Script } from './types';

// "kana romaji" pairs, in gojūon order. tools/make_audio.py reads these two lists too.
const BASIC =
  'あ a い i う u え e お o か ka き ki く ku け ke こ ko さ sa し shi す su せ se そ so た ta ち chi つ tsu て te と to な na に ni ぬ nu ね ne の no は ha ひ hi ふ fu へ he ほ ho ま ma み mi む mu め me も mo や ya ゆ yu よ yo ら ra り ri る ru れ re ろ ro わ wa を wo ん n';
const DAKUTEN =
  'が ga ぎ gi ぐ gu げ ge ご go ざ za じ ji ず zu ぜ ze ぞ zo だ da ぢ di づ du で de ど do ば ba び bi ぶ bu べ be ぼ bo ぱ pa ぴ pi ぷ pu ぺ pe ぽ po';

/** Kana whose sound differs from their romaji. */
const SOUND_OVERRIDES: Record<string, string> = { を: 'o', ぢ: 'ji', づ: 'zu' };

/** Other accepted romaji spellings. */
export const ALTERNATIVE_ROMAJI: Record<string, string[]> = {
  shi: ['si'],
  chi: ['ti'],
  tsu: ['tu'],
  fu: ['hu'],
  ji: ['zi'],
  di: ['ji', 'dzi'],
  du: ['zu', 'dzu'],
  wo: ['o'],
  n: ['nn'],
  sha: ['sya'],
  shu: ['syu'],
  sho: ['syo'],
  ja: ['zya', 'jya'],
  ju: ['zyu', 'jyu'],
  jo: ['zyo', 'jyo'],
  cha: ['tya', 'cya'],
  chu: ['tyu', 'cyu'],
  cho: ['tyo', 'cyo'],
};

type KanaWithoutSound = Omit<Kana, 'sound'>;

function parsePairs(list: string, set: KanaSet): KanaWithoutSound[] {
  const words = list.split(' ');
  const kana: KanaWithoutSound[] = [];
  for (let index = 0; index < words.length; index += 2) {
    kana.push({ hiragana: words[index], romaji: words[index + 1], set });
  }
  return kana;
}

function buildCombos(): KanaWithoutSound[] {
  const combos: KanaWithoutSound[] = [];
  const smallKana: [string, string][] = [
    ['ゃ', 'ya'],
    ['ゅ', 'yu'],
    ['ょ', 'yo'],
  ];
  // きゃ kya, ぎゃ gya, …
  const regularStarts: [string, string][] = [
    ['き', 'k'],
    ['ぎ', 'g'],
    ['に', 'n'],
    ['ひ', 'h'],
    ['び', 'b'],
    ['ぴ', 'p'],
    ['み', 'm'],
    ['り', 'r'],
  ];
  for (const [startKana, consonant] of regularStarts) {
    for (const [small, ending] of smallKana) {
      combos.push({ hiragana: startKana + small, romaji: consonant + ending, set: 'combo' });
    }
  }
  // しゃ sha, じゃ ja, ちゃ cha: the "y" is dropped
  const dropYStarts: [string, string][] = [
    ['し', 'sh'],
    ['じ', 'j'],
    ['ち', 'ch'],
  ];
  for (const [startKana, consonant] of dropYStarts) {
    for (const [small, ending] of smallKana) {
      combos.push({ hiragana: startKana + small, romaji: consonant + ending.slice(1), set: 'combo' });
    }
  }
  return combos;
}

/** Every kana in hiragana form; katakana is derived with toKatakana(). */
export const ALL_KANA: Kana[] = [
  ...parsePairs(BASIC, 'basic'),
  ...parsePairs(DAKUTEN, 'dakuten'),
  ...buildCombos(),
].map((kana) => ({ ...kana, sound: SOUND_OVERRIDES[kana.hiragana] || kana.romaji }));

/** Hiragana and katakana sit 96 code points apart. */
const KATAKANA_OFFSET = 96;

export function toKatakana(text: string): string {
  return text.replace(/[\u3041-\u3096]/g, (character) =>
    String.fromCharCode(character.charCodeAt(0) + KATAKANA_OFFSET),
  );
}

export function toHiragana(text: string): string {
  return text.replace(/[\u30a1-\u30f6]/g, (character) =>
    String.fromCharCode(character.charCodeAt(0) - KATAKANA_OFFSET),
  );
}

export function inScript(kana: Kana, script: Script): string {
  return script === 'katakana' ? toKatakana(kana.hiragana) : kana.hiragana;
}

export function isCorrectRomaji(kana: { romaji: string }, typed: unknown): boolean {
  const cleaned = String(typed || '')
    .trim()
    .toLowerCase()
    .replace(/[\s']/g, '');
  return cleaned === kana.romaji || (ALTERNATIVE_ROMAJI[kana.romaji] || []).includes(cleaned);
}

/** The sound alone doesn't say which kana is meant (ぢ sounds like じ), so the romaji is shown too. */
export function soundIsAmbiguous(kana: { sound: string; romaji: string }): boolean {
  return kana.sound !== kana.romaji;
}
