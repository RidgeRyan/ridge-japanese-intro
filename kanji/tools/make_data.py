"""Build data/kanji.json and data/strokes.json from the picked words, the memory tricks and KanjiVG.

Usage: kanji/tools/make_data.py kanji/tools/words.json path/to/kanjivg/kanji kanji/data
"""
import glob
import hashlib
import json
import os
import re
import sys

words_path, kanjivg_folder, output_folder = sys.argv[1:4]
here = os.path.dirname(os.path.abspath(__file__))
source = json.load(open(words_path))

tricks = {}
for trick_file in glob.glob(os.path.join(here, 'tricks', '*.txt')):
    for line in open(trick_file, encoding='utf8'):
        character, meaning, trick = line.rstrip('\n').split('|')
        tricks[character] = (meaning, trick)


def flatten(path_data):
    """Points along an SVG path made of M/m, C/c and S/s commands."""
    tokens = re.findall(r'[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?', path_data)
    position, points, command, last_control = 0, [], None, None
    current = (0.0, 0.0)

    def take(count):
        nonlocal position
        values = [float(token) for token in tokens[position : position + count]]
        position += count
        return values

    while position < len(tokens):
        if tokens[position].isalpha():
            command = tokens[position]
            position += 1
        relative = command.islower()
        origin = current if relative else (0.0, 0.0)
        if command in 'Mm':
            offset_x, offset_y = take(2)
            current = (origin[0] + offset_x, origin[1] + offset_y)
            points.append(current)
            last_control = None
            continue
        if command in 'Cc':
            values = take(6)
            first = (origin[0] + values[0], origin[1] + values[1])
            rest = values[2:]
        elif command in 'Ss':
            rest = take(4)
            first = (2 * current[0] - last_control[0], 2 * current[1] - last_control[1]) if last_control else current
        else:
            raise ValueError(command)
        second = (origin[0] + rest[0], origin[1] + rest[1])
        end = (origin[0] + rest[2], origin[1] + rest[3])
        for step in range(1, 13):
            along = step / 12
            back = 1 - along
            points.append(tuple(
                back**3 * current[axis] + 3 * back**2 * along * first[axis] + 3 * back * along**2 * second[axis] + along**3 * end[axis]
                for axis in (0, 1)
            ))
        current, last_control = end, second
    return points


def simplify(points, tolerance=0.6):
    """Ramer-Douglas-Peucker: drop points that barely change the line."""
    if len(points) < 3:
        return points
    (start_x, start_y), (end_x, end_y) = points[0], points[-1]
    delta_x, delta_y = end_x - start_x, end_y - start_y
    length = (delta_x**2 + delta_y**2) ** 0.5
    farthest, farthest_index = 0, 0
    for index in range(1, len(points) - 1):
        point_x, point_y = points[index]
        if length:
            gap = abs(delta_y * (point_x - start_x) - delta_x * (point_y - start_y)) / length
        else:
            gap = ((point_x - start_x) ** 2 + (point_y - start_y) ** 2) ** 0.5
        if gap > farthest:
            farthest, farthest_index = gap, index
    if farthest <= tolerance:
        return [points[0], points[-1]]
    return simplify(points[: farthest_index + 1], tolerance)[:-1] + simplify(points[farthest_index:], tolerance)


def plain_text(marked):
    return re.sub(r'\{(.*?)\|.*?\}', r'\1', marked).replace('*', '')


def clip_name(kind, text):
    return kind + hashlib.sha1(text.encode()).hexdigest()[:16]


records, strokes = [], []
for info in sorted(source.values(), key=lambda entry: (entry['grade'], entry['freq'])):
    character = info['kanji']
    meaning, trick = tricks[character]
    known = {part.strip().lower() for part in re.split('[,;]', meaning)}
    others = [part.strip() for part in info['full'].split(';')]
    others = [part for part in others if part.lower() not in known and not re.search(r'radical|kokuji', part)][:4]
    words = []
    for word in info['words']:
        entry = {'word': word['word'], 'reading': word['reading'], 'meaning': word['meaning']}
        if word.get('joyo'):
            entry['uses'] = word['joyo']
        entry['clip'] = clip_name('w', word['word'] + word['reading'])
        found = ([word] if word.get('sentence') else []) + word.get('more', [])
        if found:
            entry['sentences'] = [
                {'text': item['sentence'], 'english': item['english'], 'clip': clip_name('s', plain_text(item['sentence']))} for item in found
            ]
        words.append(entry)
    drawing = open(os.path.join(kanjivg_folder, f'{ord(character):05x}.svg'), encoding='utf8').read()
    paths = re.findall(r'<path [^>]*?\bd="([^"]+)"', drawing)
    sampled = [[round(value) for point in simplify(flatten(path)) for value in point] for path in paths]
    records.append({
        'kanji': character, 'meaning': meaning, 'also': others, 'grade': info['grade'], 'frequency': info['freq'], 'strokeCount': len(paths),
        'on': info['on'], 'kun': info['kun'], 'trick': trick, 'words': words,
    })
    strokes.append([character, sampled])

os.makedirs(output_folder, exist_ok=True)
for name, rows in (('kanji.json', records), ('strokes.json', strokes)):
    with open(os.path.join(output_folder, name), 'w', encoding='utf8') as output:
        output.write('[\n' + ',\n'.join(json.dumps(row, ensure_ascii=False, separators=(',', ':')) for row in rows) + '\n]\n')
print(len(records), 'kanji')
