import type { Kana, KanaSet, Script } from './types';

const BASIC =
  'あ a い i う u え e お o か ka き ki く ku け ke こ ko さ sa し shi す su せ se そ so た ta ち chi つ tsu て te と to な na に ni ぬ nu ね ne の no は ha ひ hi ふ fu へ he ほ ho ま ma み mi む mu め me も mo や ya ゆ yu よ yo ら ra り ri る ru れ re ろ ro わ wa を wo ん n';
const DAK =
  'が ga ぎ gi ぐ gu げ ge ご go ざ za じ ji ず zu ぜ ze ぞ zo だ da ぢ di づ du で de ど do ば ba び bi ぶ bu べ be ぼ bo ぱ pa ぴ pi ぷ pu ぺ pe ぽ po';

/** kana whose sound differs from their romaji */
const SOUND: Record<string, string> = { を: 'o', ぢ: 'ji', づ: 'zu' };

/** other accepted romaji spellings */
export const ALT: Record<string, string[]> = {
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

const parse = (s: string, set: KanaSet) => {
  const a = s.split(' ');
  const out: Omit<Kana, 'snd'>[] = [];
  for (let i = 0; i < a.length; i += 2) out.push({ h: a[i], r: a[i + 1], set });
  return out;
};

const combos: Omit<Kana, 'snd'>[] = [];
const Y: [string, string][] = [
  ['ゃ', 'ya'],
  ['ゅ', 'yu'],
  ['ょ', 'yo'],
];
for (const [c, p] of [
  ['き', 'k'],
  ['ぎ', 'g'],
  ['に', 'n'],
  ['ひ', 'h'],
  ['び', 'b'],
  ['ぴ', 'p'],
  ['み', 'm'],
  ['り', 'r'],
])
  for (const [s, v] of Y) combos.push({ h: c + s, r: p + v, set: 'combo' });
for (const [c, p] of [
  ['し', 'sh'],
  ['じ', 'j'],
  ['ち', 'ch'],
])
  for (const [s, v] of Y) combos.push({ h: c + s, r: p + v.slice(1), set: 'combo' });

/** every kana in hiragana form; katakana is derived with kata() */
export const ALL: Kana[] = [...parse(BASIC, 'basic'), ...parse(DAK, 'dak'), ...combos].map((x) => ({
  ...x,
  snd: SOUND[x.h] || x.r,
}));

export const kata = (s: string): string =>
  s.replace(/[\u3041-\u3096]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96));
export const toHira = (s: string): string =>
  s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
export const conv = (x: Kana, sc: Script): string => (sc === 'k' ? kata(x.h) : x.h);

export const okRead = (it: { r: string }, typed: unknown): boolean => {
  const t = String(typed || '')
    .trim()
    .toLowerCase()
    .replace(/[\s']/g, '');
  return t === it.r || (ALT[it.r] || []).includes(t);
};

/** the sound alone doesn't say which kana is meant (ぢ sounds like じ), so show the romaji */
export const ambiguous = (it: { snd: string; r: string }): boolean => it.snd !== it.r;
