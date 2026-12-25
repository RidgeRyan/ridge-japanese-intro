/** Run with: npm test. Simulates handwriting for a sample of kanji and checks the grader, readings and schedule. */
import { readFileSync } from 'node:fs';
import { allKanji, loadKanji, referenceStrokes } from '../src/data';
import { checkDrawing } from '../src/grader';
import { readingMatches } from '../src/reading';
import {
  emptyEntry,
  learnedEarlier,
  learnedOn,
  recordResult,
  statusOf,
  todaysKanji,
  type Entries,
} from '../src/schedule';
import { searchKanji } from '../src/search';
import type { Stroke } from '../src/types';

const dataFolder = process.env.DATA_FOLDER ?? 'kanji';
globalThis.fetch = (async (path: string) => new Response(readFileSync(`${dataFolder}/${path}`))) as typeof fetch;

let seed = 7;
function random(): number {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
const spread = (size: number) => (random() + random() + random() - 1.5) * size;

/** Shift, stretch and tilt the whole kanji a little, then every stroke by itself. */
function handwrite(strokes: Stroke[], wobble: number): Stroke[] {
  const tilt = spread(wobble * 1.5);
  const stretch = 1 + spread(wobble * 2);
  return strokes.map((stroke) => {
    const offsetX = spread(wobble);
    const offsetY = spread(wobble);
    const strokeTilt = spread(wobble * 2);
    const strokeScale = 1 + spread(wobble * 3);
    const [middleX, middleY] = stroke[Math.floor(stroke.length / 2)].map((value) => value / 109);
    return stroke.map(([pointX, pointY]) => {
      const fromMiddleX = (pointX / 109 - middleX) * strokeScale;
      const fromMiddleY = (pointY / 109 - middleY) * strokeScale;
      const placedX = middleX + fromMiddleX - strokeTilt * fromMiddleY + offsetX;
      const placedY = middleY + fromMiddleY + strokeTilt * fromMiddleX + offsetY;
      return [placedX * stretch - tilt * placedY, placedY + tilt * placedX];
    });
  });
}

let failures = 0;
function expect(condition: boolean, message: string): void {
  if (!condition) {
    failures++;
    console.log('FAIL', message);
  }
}

await loadKanji(() => {});
expect(allKanji.length === 2136, '2,136 kanji');

const sampled = allKanji.filter((_, position) => position % Number(process.env.EVERY ?? 9) === 0);
for (const wobble of [0.04, 0.08, 0.12]) {
  const passedBy = { neat: 0, reordered: 0, missing: 0, extra: 0 };
  const rejected: string[] = [];
  const startTime = performance.now();
  for (const { kanji } of sampled) {
    const drawn = handwrite(referenceStrokes(kanji), wobble);
    const neat = checkDrawing(drawn, kanji);
    if (neat.passed) passedBy.neat++;
    else rejected.push(`${kanji}${neat.looksLike ?? ''}${neat.score.toFixed(2)}`);
    const swapped = drawn.slice().reverse();
    if (checkDrawing(swapped, kanji).passed) passedBy.reordered++;
    const dropped = Math.floor(random() * drawn.length);
    if (
      checkDrawing(
        drawn.filter((_, index) => index !== dropped),
        kanji,
      ).passed
    )
      passedBy.missing++;
    const extra: Stroke = [
      [0.2 + random() * 0.6, 0.2 + random() * 0.6],
      [0.2 + random() * 0.6, 0.2 + random() * 0.6],
    ];
    if (checkDrawing([...drawn, extra], kanji).passed) passedBy.extra++;
  }
  const milliseconds = (performance.now() - startTime) / sampled.length / 4;
  const percent = (count: number) => ((100 * count) / sampled.length).toFixed(1) + '%';
  console.log(
    `wobble ${wobble}: neat ${percent(passedBy.neat)}, any order ${percent(passedBy.reordered)}, ` +
      `stroke missing ${percent(passedBy.missing)}, stroke added ${percent(passedBy.extra)}, ${milliseconds.toFixed(0)} ms each`,
  );
  console.log('  rejected:', rejected.slice(0, 25).join(' '));
  if (wobble < 0.1) expect(passedBy.neat / sampled.length > 0.93, `neat drawings pass at wobble ${wobble}`);
}

const similar =
  '土士 末未 人入 大犬 太大 日目 待持 石右 千干 午牛 王玉 八人 力刀 白自 鳥烏 問間 矢失 住往 綱網 己已 木本 師帥 天夫 見貝 夕タ 水氷 住注 休体 学字 左右 因困 科料 微徴 若苦 考孝 輪輸';
let confused = 0;
let trials = 0;
for (const [first, second] of similar.split(' ').map((pair) => [...pair])) {
  if (!referenceStrokes(first).length || !referenceStrokes(second).length) continue;
  const accepted: number[] = [0, 0];
  for (let repeat = 0; repeat < 10; repeat++) {
    if (checkDrawing(handwrite(referenceStrokes(first), 0.07), second).passed) accepted[0]++;
    if (checkDrawing(handwrite(referenceStrokes(second), 0.07), first).passed) accepted[1]++;
  }
  trials += 20;
  confused += accepted[0] + accepted[1];
  if (accepted[0] + accepted[1] > 2) console.log(`  ${first}/${second} mixed up: ${accepted}`);
}
console.log(`similar pairs accepted wrongly: ${confused} of ${trials}`);

const readingCases: [string, string, boolean][] = [
  ['さんにん', 'sannin', true],
  ['さんにん', 'sanin', false],
  ['きんゆう', "kin'yuu", true],
  ['きんゆう', 'kinnyuu', true],
  ['おんな', 'onna', true],
  ['おんな', 'ona', false],
  ['がっこう', 'gakkou', true],
  ['がっこう', 'gakkō', true],
  ['がっこう', 'gakko', false],
  ['いっち', 'itchi', true],
  ['いっち', 'icchi', true],
  ['じしょ', 'jisho', true],
  ['じしょ', 'zisyo', true],
  ['つづく', 'tsuzuku', true],
  ['つづく', 'tsuduku', true],
  ['しんぶん', 'shimbun', true],
  ['おおきい', 'ōkii', true],
  ['ふじさん', 'fujisan', true],
  ['ひと', 'ひと', true],
  ['ひと', 'ヒト', true],
  ['ひと', 'hito ', true],
  ['ひと', 'hiti', false],
  ['ざっし', 'zasshi', true],
  ['しゅっちょう', 'shutchou', true],
];
for (const [reading, typed, expected] of readingCases) {
  expect(readingMatches(typed, [reading]) === expected, `${typed} for ${reading} should be ${expected}`);
}
for (const info of allKanji) {
  for (const word of info.words) expect(readingMatches(word.reading, [word.reading]), `${word.reading} matches itself`);
}

const found = (text: string) => searchKanji(allKanji, text).map((info) => info.kanji);
const searchCases: [string, string][] = [
  ['mizu', '水'],
  ['MIZU', '水'],
  ['みず', '水'],
  ['スイ', '水'],
  ['water', '水'],
  ['水', '水'],
  ['taberu', '食'],
  ['shoku', '食'],
  ['syoku', '食'],
  ['kyou', '京'],
  ['kyō', '京'],
  ['tsuki', '月'],
  ['sake', '酒'],
  ['to', '戸'],
  ['hi', '火'],
  ['hi', '日'],
];
for (const [text, kanji] of searchCases) expect(found(text).includes(kanji), `searching ${text} finds ${kanji}`);
expect(found('to').indexOf('戸') < found('to').indexOf('町'), 'a reading comes before the start of an English word');
expect(found('zzzz').length === 0, 'nonsense finds nothing');
// every kanji can be found by each of its readings and by its meaning
for (const info of allKanji) {
  expect(searchKanji([info], info.meaning).length === 1, `${info.kanji} is found by its meaning`);
  for (const reading of [...info.on, ...info.kun]) {
    const plain = reading.replace(/[.-]/g, '');
    expect(searchKanji([info], plain).length === 1, `${info.kanji} is found by ${plain}`);
  }
}

// 12 days of three a day, always quizzed on those and six earlier ones, with one kanji missed every time
const entries: Entries = new Map();
let clock = 1;
const missedKanji = allKanji[0].kanji;
let missedLast = 100;
for (let day = 100; day < 112; day++) {
  const today = todaysKanji(entries, allKanji, 'grade', day, 3);
  expect(today.length === 3, 'three kanji a day');
  for (const kanji of today) entries.set(kanji, { ...emptyEntry(), learnedAt: ++clock, learnedDay: day });
  expect(todaysKanji(entries, allKanji, 'grade', day, 3).join() === today.join(), 'today stays the same once learned');
  const quizzed = [...learnedOn(entries, day), ...learnedEarlier(entries, day, 6)];
  expect(new Set(quizzed).size === Math.min(9, (day - 99) * 3), 'three new and six earlier kanji');
  if (quizzed.includes(missedKanji)) missedLast = day;
  expect(day - missedLast < 3, 'a missed kanji keeps coming back');
  for (const kanji of quizzed) {
    entries.set(kanji, recordResult(entries.get(kanji)!, kanji !== missedKanji, day, false, ++clock));
    // a second quiz on the same day changes nothing
    expect(
      recordResult(entries.get(kanji)!, false, day, false, 0) === entries.get(kanji),
      'first quiz of the day counts',
    );
  }
}
expect(statusOf(entries.get(missedKanji)) === 'learning', 'missed kanji is not known');
expect(statusOf(entries.get(allKanji[1].kanji)) === 'known', 'three right days makes it known');
for (const count of [0, 1, 3, 12, 20, 40]) {
  const earlier = learnedEarlier(entries, 111, count);
  expect(earlier.length === Math.min(count, 33) && new Set(earlier).size === earlier.length, `${count} earlier kanji`);
}
expect(!learnedEarlier(entries, 111, 40).some((kanji) => entries.get(kanji)!.learnedDay === 111), 'none from today');
expect(todaysKanji(entries, allKanji, 'grade', 111, 5).length === 5, 'raising the number adds kanji today');
expect(todaysKanji(entries, allKanji, 'grade', 111, 1).length === 3, 'lowering it keeps the ones learned today');
expect(todaysKanji(entries, allKanji, 'grade', 112, 0).length === 0, 'no new kanji when reviewing only');
const corrected = recordResult(recordResult({ ...emptyEntry(), streak: 2 }, false, 5, false, 1), true, 5, true, 2);
expect(corrected.streak === 3, 'overruling a miss restores the streak');

console.log(failures ? `${failures} failed` : 'all checks passed');
process.exitCode = failures ? 1 : 0;
