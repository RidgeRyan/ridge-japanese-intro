# Ridge's Kana Check

A small tool I built to practise my kana. It quizzes you on what kana sound like, has you draw them from memory, and only tells you how you did once the quiz is over. It also has a drawing practice page with stroke-order guides.

It's one HTML file with no build step, no server and no tracking. Anyone is welcome to use it to practise, or fork it and make their own version.

## Use it

Download `index.html` and open it in a browser. That's it.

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

## Known limits

- The kana list isn't exhaustive. It covers the 208 most common kana (46 basic, 25 dakuten and 33 combos, in both scripts), aimed at beginners and at intermediate learners refreshing their memory. Extended katakana (ファ, ティ, ヴ and so on) may come later.
- The drawing check was tuned on generated handwriting, so it can reject a correct but unusual drawing.
- へ/ヘ, べ/ベ and ぺ/ペ are accepted in either script, because they look the same when drawn.

## Credits and licenses

- App code: MIT, see [LICENSE](LICENSE).
- Stroke data: [KanjiVG](https://kanjivg.tagaini.net/) by Ulrich Apel, CC BY-SA 3.0. The compressed stroke data inside `index.html` stays under CC BY-SA 3.0.
- Fonts: Klee One and Zen Kaku Gothic New, loaded from Google Fonts, SIL Open Font License.
- Optional audio: VOICEVOX:春日部つむぎ, generated locally. See [NOTICE](NOTICE).
