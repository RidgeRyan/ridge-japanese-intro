"""Record the example words and sentences with VOICEVOX (春日部つむぎ), one mp3 per text.

Usage: kanji/tools/make_audio.py --words kanji/tools/words.json --out kanji/clips/ --vvm 0.vvm --dict open_jtalk_dic --onnxruntime libvoicevox_onnxruntime.so [--part 0 --parts 4]
Finished clips are skipped, so it can be stopped and restarted.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess

from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

arguments = argparse.ArgumentParser()
arguments.add_argument('--words', required=True)
arguments.add_argument('--out', required=True)
arguments.add_argument('--vvm', required=True)
arguments.add_argument('--dict', required=True)
arguments.add_argument('--onnxruntime', required=True)
arguments.add_argument('--style', type=int, default=8)
arguments.add_argument('--part', type=int, default=0)
arguments.add_argument('--parts', type=int, default=1)
options = arguments.parse_args()

VOWEL_ROWS = {'a': 'あかがさざただなはばぱまやらわゃ', 'i': 'いきぎしじちにひびぴみり', 'u': 'うくぐすずつぬふぶぷむゆるゅゔ', 'e': 'えけげせぜてでねへべぺめれ', 'o': 'おこごそぞとどのほぼぽもよろをょ'}
VOWEL_OF = {character: vowel for vowel, row in VOWEL_ROWS.items() for character in row}


def spoken_form(text):
    """Hiragana as it sounds, so がっこう and ガッコオ compare equal."""
    text = ''.join(chr(ord(character) - 96) if 'ァ' <= character <= 'ヶ' else character for character in text)
    text = re.sub(r"[^ぁ-ゖー]", '', text).replace('を', 'お').replace('ぢ', 'じ').replace('づ', 'ず')
    spoken = ''
    for character in text:
        previous = VOWEL_OF.get(spoken[-1]) if spoken else None
        if character == 'ー' and previous:
            character = {'a': 'あ', 'i': 'い', 'u': 'う', 'e': 'え', 'o': 'お'}[previous]
        elif character == 'う' and previous == 'o':
            character = 'お'
        elif character == 'い' and previous == 'e':
            character = 'え'
        spoken += character
    return spoken


def plain_text(marked):
    return re.sub(r'\{(.*?)\|.*?\}', r'\1', marked).replace('*', '')


def with_target_in_kana(marked):
    """The sentence with the practised word written in kana, for when the voice misreads the kanji."""
    kana = re.sub(r'\*(.*?)\*', lambda match: re.sub(r'\{.*?\|(.*?)\}', r'\1', match.group(1)), marked)
    return plain_text(kana)


def clip_name(kind, text):
    return kind + hashlib.sha1(text.encode()).hexdigest()[:16] + '.mp3'


jobs = {}
later_words = {}
later_sentences = {}
for info in sorted(json.load(open(options.words)).values(), key=lambda entry: (entry['grade'], entry['freq'])):
    # the first year of lessons comes first, then every other word, then the other sentences
    words, sentences = (jobs, jobs) if info['grade'] <= 3 else (later_words, later_sentences)
    for word in info['words']:
        words[clip_name('w', word['word'] + word['reading'])] = (word['word'], [word['reading']], word['reading'])
        for sentence in ([word] if word.get('sentence') else []) + word.get('more', []):
            marked = sentence['sentence']
            targets = [re.sub(r'\{.*?\|(.*?)\}', r'\1', target) for target in re.findall(r'\*(.*?)\*', marked)]
            sentences[clip_name('s', plain_text(marked))] = (plain_text(marked), targets, with_target_in_kana(marked))

jobs = {**jobs, **later_words, **later_sentences}

runtime = Onnxruntime.load_once(filename=options.onnxruntime)
synthesizer = Synthesizer(runtime, OpenJtalk(options.dict), cpu_num_threads=1)
with VoiceModelFile.open(options.vvm) as model:
    synthesizer.load_voice_model(model)

os.makedirs(options.out, exist_ok=True)
for name, (text, targets, fallback) in list(jobs.items())[options.part :: options.parts]:
    path = os.path.join(options.out, name)
    if os.path.exists(path):
        continue
    try:
        query = synthesizer.create_audio_query(text, options.style)
    except Exception:
        text = fallback  # a few rare characters can't be read, but their kana can
        query = synthesizer.create_audio_query(text, options.style)
    heard = spoken_form(query.kana)
    is_word = name.startswith('w')
    expected = [spoken_form(target) for target in targets]
    if (is_word and heard != expected[0]) or not all(target in heard for target in expected):
        try:
            query = synthesizer.create_audio_query(fallback, options.style)
        except Exception:
            print('could not read', fallback)
            continue
    query.speed_scale = 0.9
    query.pre_phoneme_length = 0.05
    query.post_phoneme_length = 0.1
    query.output_sampling_rate = 24000
    subprocess.run(
        ['ffmpeg', '-loglevel', 'error', '-y', '-f', 'wav', '-i', '-', '-ac', '1', '-ar', '24000', '-b:a', '32k', '-f', 'mp3', path + '.part'],
        input=synthesizer.synthesis(query, options.style), check=True,
    )
    os.rename(path + '.part', path)
print('part', options.part, 'done')
