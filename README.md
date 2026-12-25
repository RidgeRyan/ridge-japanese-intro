# Ridge's Japanese Intro

Two small sites I built to practice my Japanese, Ridge's Kana Check and Ridge's Kanji Check:

- **Kana Check** quizzes you on what kana sound like, has you draw them from memory, and only tells you how you did once the quiz is over.
- **Kanji Check** teaches a few jōyō kanji a day and quizzes you on them and on earlier ones, until you know all 2,136 well.

They run entirely in your browser: no server, no account and no tracking. Anyone is welcome to use them to practise, or fork them and make their own version.

> **Disclaimer:** this project is vibe coded. I built it quickly with an AI coding assistant for my own practice, and it hasn't had a careful human code review. It works for me, but expect rough edges, and check the code yourself before reusing parts of it in anything important.

## Use it

Download the repo (**Code**, then **Download ZIP**), unzip it, and open `kana/index.html` or `kanji/index.html` in a browser. There's nothing to install or build. A button beside the tabs switches between the two.

Your settings, scores and progress are saved in your browser's local storage and never leave your device. Clearing your browser's site data erases them.

## Kana Check

- **Quizzes:** draw a kana from its sound (with a button to show the romaji), pick the kana you heard, or type the romaji for a kana. Mix them, choose hiragana, katakana or both, and pick basic kana, dakuten (が, ぱ) and combos (きゃ).
- **No spoilers:** answers stay hidden until the end, unless you turn on "Show answers as I go".
- **Automatic drawing check:** your strokes are compared with KanjiVG stroke data for shape, direction and order. You can overrule it on the results page.
- **Drawing practice:** a kana chart with kana and stroke-order guides (still or animated), a grid, brush sizes, pen-pressure support, and an option to hide the guide and chart so you draw from memory.
- **Missed kana:** the kana you get wrong come up more often, and you can jump straight to practising them.
- **Romaji on the chart:** a button shows how each kana is read, for finding your way around as a beginner.

## Kanji Check

- **New kanji every day:** five, or as many as you choose, each with stroke order, readings, a trick to remember it, and example words and sentences for its different readings. Missed days don't pile up.
- **Definitions:** tap any word in a sentence for its dictionary entry, with links to the pages of its kanji. A word with several meanings starts with the one it has in that sentence.
- **A daily quiz:** on the day's new kanji and as many earlier ones as you choose. Draw each kanji, then pick its meaning or type a reading. A kanji is known well after three quiz days in a row without a miss, and ones you haven't mastered keep coming back.
- **Quizzes for each grade:** practise 10, 20, 40 or all of a school grade's kanji.
- **Every jōyō kanji:** browse by grade, or search by kanji, meaning or reading, in kana or romaji.

## Audio

Out of the box both sites speak with your device's Japanese text-to-speech voice. Quality depends on your system; Microsoft "Natural" voices on Windows and the Google voices in Chrome sound best.

I use clips made with [VOICEVOX](https://voicevox.hiroshiba.jp/) (VOICEVOX:春日部つむぎ). They aren't in this repo, because the voice's terms don't allow redistributing the audio itself. To make your own, install the [voicevox_core](https://github.com/VOICEVOX/voicevox_core/releases) Python wheel (0.17.x), its ONNX Runtime build, the Open JTalk dictionary and `ffmpeg`, and get a voice model such as `0.vvm` from [voicevox_vvm](https://github.com/VOICEVOX/voicevox_vvm).

For kana:

```
python kana/tools/make_audio.py --vvm path/to/0.vvm --dict path/to/open_jtalk_dic_utf_8-1.11 --onnxruntime path/to/libvoicevox_onnxruntime.so
```

This writes `kana/audio.js`, which the site picks up by itself.

For kanji (about 10,900 clips, so it takes hours):

```
python kanji/tools/make_audio.py --words kanji/tools/words.json --out kanji/clips --vvm path/to/0.vvm --dict path/to/open_jtalk_dic_utf_8-1.11 --onnxruntime path/to/libvoicevox_onnxruntime.so
python kanji/tools/pack_audio.py kanji/data/kanji.json kanji/clips kanji/audio
```

Browsers don't let a page opened from a folder read these clips, so start a local server with `python -m http.server` and open `http://localhost:8000/kanji/`.

The clips are in `.gitignore`. Please don't publish them as sound files.

## Changing the code

Both sites are written in TypeScript, and each is bundled into a single `index.html`. The built files are committed, so people who only want to use the sites never need to build anything.

To work on them you need [Node.js](https://nodejs.org/) 18 or newer:

```
npm install
npm run build      # bundle both sites
npm run check      # type-check, then build
npm test           # test the kanji drawing check, readings and schedule
npm run format     # format the code with Prettier
```

Commit the rebuilt `kana/index.html` and `kanji/index.html` with your changes.

If a change uses something made by someone else, credit it in the same commit: in [NOTICE](NOTICE), in the credits below, and in the Credits section of each site that uses it.

### Layout

| Path | What it is |
| --- | --- |
| `build.mjs` | Builds both sites. |
| `kana/src/`, `kanji/src/` | Each site's page, styles and code. `main.ts` is the entry point and `ui/` has one file per page. |
| `*/src/grader.ts` | The stroke-matching drawing check. |
| `*/src/pad.ts` | The drawing pad: input, pen pressure and brush sizes. |
| `*/src/speech.ts` | Audio: VOICEVOX clips or the device voice. |
| `*/src/pages.ts` | Splits long screens into pages on phones. The same file in both sites. |
| `*/src/store.ts` | What is saved in local storage. |
| `kana/src/kvg.json` | Stroke data for the kana. |
| `kanji/src/schedule.ts` | Which kanji are new today, in the daily quiz, or known well. |
| `kanji/data/` | Readings, tricks, words and sentences (`kanji.json`) and stroke data (`strokes.json`), built by `kanji/tools/make_data.py`. |
| `kanji/data/dictionary.json` | Definitions of the words in the sentences, built by `kanji/tools/make_dictionary.py`. Run it after `make_data.py`. |
| `kanji/tools/tricks/` | The memory tricks, one `kanji\|meaning\|trick` per line. |
| `kanji/tools/meanings.json` | The meaning each word has in its sentence, chosen from its dictionary entry. `make_dictionary.py` reads it. |
| `kanji/tools/words.json` | The chosen words and sentences, with their Tatoeba sentence numbers. |

The header, footer and change log styles are the same in both `styles.css` files, so nothing moves when you switch sites. Change them together.

## Known limits

- The kana list covers the 208 most common kana (46 basic, 25 dakuten and 33 combos, in both scripts). Extended katakana (ファ, ティ, ヴ and so on) may come later.
- The drawing checks were tuned on generated handwriting, so they can reject a correct but unusual drawing. Kanji that differ only in stroke length, such as 末 and 未, are sometimes mixed up.
- へ/ヘ, べ/ベ and ぺ/ペ are accepted in either script, because they look the same when drawn.
- The furigana in the kanji sentences was added by software, so a few may be off.

## Credits and licenses

My own work here is free for anyone to use, change and share for any purpose under the MIT License, see [LICENSE](LICENSE). The rest keeps its own terms, with details in [NOTICE](NOTICE):

- Stroke data: [KanjiVG](https://kanjivg.tagaini.net/) by Ulrich Apel, CC BY-SA 3.0.
- Kanji and words: [Kanjium](https://github.com/mifunetoshiro/kanjium) by Uros O., CC BY-SA 4.0, using the KANJIDIC and JMdict files of the [Electronic Dictionary Research and Development Group](https://www.edrdg.org/).
- Definitions: [JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project) and [JMnedict](https://www.edrdg.org/enamdict/enamdict_doc.html), the property of the same group, used in conformance with its [licence](https://www.edrdg.org/edrdg/licence.html), CC BY-SA 4.0. Sentences are split into words with [Sudachi](https://github.com/WorksApplications/sudachi.rs).
- Sentences: [Tatoeba](https://tatoeba.org/), CC BY 2.0 FR, plus some written for this project.
- Fonts: [Klee One](https://github.com/fontworks-fonts/Klee) by Fontworks and [Zen Kaku Gothic New](https://github.com/googlefonts/zen-kakugothic) by Yoshimichi Ohira, loaded from Google Fonts, SIL Open Font License.
- Speaker icon: based on Google's [Material Icons](https://github.com/google/material-design-icons), Apache License 2.0.
- Optional audio: VOICEVOX:春日部つむぎ, generated locally.
