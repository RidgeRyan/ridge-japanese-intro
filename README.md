# Ridge's Kana Check

A small tool I built to practise my kana. It quizzes you on what kana sound like, has you draw them from memory, and only tells you how you did once the quiz is over. It also has a drawing practice page with stroke-order guides.

It runs entirely in your browser: no server, no account and no tracking. Anyone is welcome to use it to practise, or fork it and make their own version.

> **Disclaimer:** this project is vibe coded. I built it quickly with an AI coding assistant for my own practice, and it hasn't had a careful human code review. It works for me, but expect rough edges, and check the code yourself before reusing parts of it in anything important.

## Use it

Download `index.html` and open it in a browser. That's it, with no install or build needed.

Your settings, recent scores and missed kana are saved in your browser's local storage and never leave your device.

## What it does

- **Quizzes:** draw a kana from its sound, pick the kana you heard, or type the romaji for a kana. Mix them, choose hiragana, katakana or both, and pick basic kana, dakuten (が, ぱ) and combos (きゃ).
- **No spoilers:** answers stay hidden until the end, unless you turn on "Show answers as I go".
- **Automatic drawing check:** your strokes are compared with KanjiVG stroke data for shape, direction and order. You can overrule it on the results page.
- **Drawing practice:** a kana chart with kana and stroke-order guides (still or animated), a grid, brush sizes, pen-pressure support, and an option to hide the chart so you draw from memory.
- **Missed kana:** the kana you get wrong come up more often, and you can jump straight to practising them.

## Audio

The app speaks each kana. Out of the box it uses your device's Japanese text-to-speech voice. Quality depends on your system; Microsoft "Natural" voices on Windows and the Google voices in Chrome sound best.

I use clips made with [VOICEVOX](https://voicevox.hiroshiba.jp/) (VOICEVOX:春日部つむぎ). They aren't in this repo, because the voice's terms don't allow redistributing the audio itself. To make your own:

1. Install the [voicevox_core](https://github.com/VOICEVOX/voicevox_core/releases) Python wheel (0.17.x), its ONNX Runtime build, the Open JTalk dictionary, and `ffmpeg`.
2. Get a voice model such as `0.vvm` from [voicevox_vvm](https://github.com/VOICEVOX/voicevox_vvm).
3. Run:
   ```
   python tools/make_audio.py --vvm path/to/0.vvm --dict path/to/open_jtalk_dic_utf_8-1.11 --onnxruntime path/to/libvoicevox_onnxruntime.so
   ```
4. Keep the generated `audio.js` next to `index.html`. The app picks it up automatically and shows the VOICEVOX credit.

`audio.js` is in `.gitignore`. Please don't publish it.

## Changing the code

The app is written in TypeScript and bundled into the single `index.html` at the root of the repo. That built file is committed, so people who only want to use the app never need to build anything.

To work on it you need [Node.js](https://nodejs.org/) 18 or newer:

```
npm install
npm run build      # bundle src/ into index.html
npm run check      # type-check, then build
npm run format     # format the TypeScript and CSS with Prettier
```

Then open `index.html` to try your changes, and commit the rebuilt `index.html` with them.

### Layout

| Path | What it is |
| --- | --- |
| `src/index.html` | Page markup. `build.mjs` inlines the CSS and script into it. |
| `src/styles.css` | All styles. |
| `src/main.ts` | Entry point: wires up the pages, header and tabs. |
| `src/types.ts` | Shared types (kana, quiz items, settings, state). |
| `src/kana.ts` | The kana list, romaji spellings and script conversion. |
| `src/grader.ts` | The stroke-matching drawing check. |
| `src/check.ts` | Grading helpers used by the quiz and practice pages. |
| `src/kvg.json` | KanjiVG stroke data (CC BY-SA 3.0, see NOTICE). |
| `src/pad.ts` | The drawing pad: input, pen pressure and brush sizes. |
| `src/speech.ts` | Audio: VOICEVOX clips or the device voice, volume and auto-play. |
| `src/store.ts` | Saved settings, scores and results in local storage. |
| `src/state.ts` | App state and switching between pages. |
| `src/ui/setup.ts` | The quiz menu and how questions are picked. |
| `src/ui/quiz.ts` | Asking questions. |
| `src/ui/results.ts` | The results page. |
| `src/ui/practice.ts` | Drawing practice, the guides and the paged kana chart. |
| `tools/make_audio.py` | Generates the optional VOICEVOX clips. |

## Known limits

- The kana list isn't exhaustive. It covers the 208 most common kana (46 basic, 25 dakuten and 33 combos, in both scripts), aimed at beginners and at intermediate learners refreshing their memory. Extended katakana (ファ, ティ, ヴ and so on) may come later.
- The drawing check was tuned on generated handwriting, so it can reject a correct but unusual drawing.
- へ/ヘ, べ/ベ and ぺ/ペ are accepted in either script, because they look the same when drawn.

## Credits and licenses

- App code: MIT, see [LICENSE](LICENSE).
- Stroke data: [KanjiVG](https://kanjivg.tagaini.net/) by Ulrich Apel, CC BY-SA 3.0. `src/kvg.json`, and the copy bundled into `index.html`, stay under CC BY-SA 3.0.
- Fonts: Klee One and Zen Kaku Gothic New, loaded from Google Fonts, SIL Open Font License.
- Optional audio: VOICEVOX:春日部つむぎ, generated locally. See [NOTICE](NOTICE).
