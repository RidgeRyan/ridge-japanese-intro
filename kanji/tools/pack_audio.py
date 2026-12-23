"""Join the recorded clips into one mp3 per 60 kanji, plus index.json with every clip's place.

Usage: kanji/tools/pack_audio.py kanji/data/kanji.json kanji/clips kanji/audio
Clips that don't exist yet are left out; the site then uses the device's voice for them.
"""
import json
import os
import sys

KANJI_PER_PACK = 60
kanji_path, clips_folder, output_folder = sys.argv[1:4]
kanji_list = json.load(open(kanji_path, encoding='utf8'))
os.makedirs(output_folder, exist_ok=True)
missing, indexes = 0, []
for start in range(0, len(kanji_list), KANJI_PER_PACK):
    index, sound = {}, bytearray()
    for info in kanji_list[start : start + KANJI_PER_PACK]:
        for word in info['words']:
            for clip in [word['clip']] + [sentence['clip'] for sentence in word.get('sentences', [])]:
                clip_path = os.path.join(clips_folder, clip + '.mp3')
                if clip in index:
                    continue
                if not os.path.exists(clip_path) or not os.path.getsize(clip_path):
                    missing += 1
                    continue
                data = open(clip_path, 'rb').read()
                index[clip] = [len(sound), len(data)]
                sound += data
    # count from the end: storage services may add a tag at the start of an mp3, which moves everything
    index = {clip: [len(sound) - offset, length] for clip, (offset, length) in index.items()}
    name = os.path.join(output_folder, f'pack{start // KANJI_PER_PACK:02d}')
    with open(name + '.mp3', 'wb') as output:
        output.write(sound)
    indexes.append(index)
with open(os.path.join(output_folder, 'index.json'), 'w') as output:
    output.write('[\n' + ',\n'.join(json.dumps(index, separators=(',', ':')) for index in indexes) + '\n]\n')
print(f'{missing} clips missing')
