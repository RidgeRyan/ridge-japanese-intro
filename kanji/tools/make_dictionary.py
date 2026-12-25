"""Split every sentence into words, and write a small dictionary with only the words the sentences use.

Needs `pip install sudachipy sudachidict_core` and the jamdict.db file from the jamdict-data package on PyPI
(JMdict and JMnedict in one SQLite file).

Usage: kanji/tools/make_dictionary.py path/to/jamdict.db kanji/data

Adds "parts" to each sentence in kanji.json: start, length, dictionary entry and meaning here of each word, over and
over in one flat list. Writes dictionary.json: one [word, reading, written with kanji, senses, meanings here] list per
entry, where a sense is [kind of word, meanings, note]. The meaning here is a position in the entry's last list, or -1
for a word with one meaning only.

meanings.json, next to this script, has the meaning that each word with several meanings has in its sentence, under the
sentence's clip and the word's position. Where that is [word, reading, meaning], the word is that other entry.
"""
import collections
import copy
import json
import os
import re
import sqlite3
import sys

from sudachipy import Dictionary, SplitMode

database_path, data_folder = sys.argv[1:3]
report_path = sys.argv[3] if len(sys.argv) > 3 else None
kanji_path = os.path.join(data_folder, 'kanji.json')
kanji_infos = json.load(open(kanji_path, encoding='utf8'))
database = sqlite3.connect(database_path)
meanings_here = json.load(open(os.path.join(os.path.dirname(__file__), 'meanings.json'), encoding='utf8'))
tokenizer = Dictionary().tokenizer()

MOST_SENSES = 5
MOST_MEANINGS = 4
LONGEST_EXPRESSION = 7
HAS_KANJI = re.compile(r'[㐀-鿿々〆ヶ]')
IS_WORD = re.compile(r'[ぁ-ゖァ-ヺー㐀-鿿々〆ヶA-Za-zＡ-Ｚａ-ｚ]')

# JMdict's name for a kind of word → what the site shows
KINDS = [
    ('noun or participle which takes', 'noun, takes する'),
    ('nouns which may take the genitive', 'noun, takes の'),
    ('noun or verb acting prenominally', 'before a noun'),
    ('noun, used as a suffix', 'suffix'),
    ('noun, used as a prefix', 'prefix'),
    ('noun (common)', 'noun'),
    ('expressions', 'expression'),
    ('adjectival nouns', 'な adjective'),
    ('adjective (keiyoushi)', 'い adjective'),
    ("'taru' adjective", 'たる adjective'),
    ('auxiliary adjective', 'helper adjective'),
    ('adverb', 'adverb'),
    ('Ichidan verb', 'る verb'),
    ('Godan verb', 'う verb'),
    ('suru verb', 'する verb'),
    ('Kuru verb', 'irregular verb'),
    ('auxiliary', 'helper verb'),
    ('interjection', 'interjection'),
    ('pre-noun adjectival', 'before a noun'),
    ('pronoun', 'pronoun'),
    ('counter', 'counter'),
    ('numeric', 'number'),
    ('conjunction', 'conjunction'),
    ('particle', 'particle'),
    ('copula', 'copula'),
    ('prefix', 'prefix'),
    ('suffix', 'suffix'),
    ('transitive verb', 'takes を'),
    ('intransitive verb', 'no を'),
]
NOTES = {
    'honorific or respectful (sonkeigo) language': 'respectful',
    'humble (kenjougo) language': 'humble',
    'polite (teineigo) language': 'polite',
    'colloquialism': 'casual',
    'slang': 'slang',
    'derogatory': 'insulting',
    'vulgar expression or word': 'vulgar',
    'familiar language': 'familiar',
    "children's language": "children's word",
    'female term or language': 'mostly said by women',
    'male term or language': 'mostly said by men',
    'literary or formal term': 'formal',
    'dated term': 'old-fashioned',
    'idiomatic expression': 'idiom',
    'proverb': 'proverb',
    'abbreviation': 'short form',
}
SMALL_WORDS = set('the and for with you not are was were has have had his her him she they that this from but one who what'.split())
OLD = {'archaism', 'obsolete term', 'obscure term', 'rare'}
USUALLY_KANA = 'word usually written using kana alone'
NAME_KINDS = {
    'surname': 'surname', 'given': 'given name', 'fem': 'given name', 'masc': 'given name', 'person': 'person',
    'place': 'place', 'station': 'station', 'company': 'company', 'organization': 'organization',
    'product': 'product', 'work': 'title', 'unclass': 'name',
}  # fmt: skip
# Sudachi's part of speech → words found in JMdict's kinds that agree with it
AGREEING = {
    '名詞': ('noun', 'numeric', 'counter'),
    '代名詞': ('pronoun',),
    '動詞': ('Ichidan', 'Godan', 'suru verb', 'Kuru verb', 'transitive verb', 'auxiliary verb'),
    '形容詞': ('adjective (keiyoushi)', 'auxiliary adjective'),
    '形状詞': ('adjectival nouns', "'taru'", 'noun'),
    '副詞': ('adverb',),
    '連体詞': ('pre-noun', 'prenominally'),
    '接続詞': ('conjunction',),
    '感動詞': ('interjection',),
    '助詞': ('particle',),
    '助動詞': ('auxiliary', 'copula'),
    '接頭辞': ('prefix',),
    '接尾辞': ('suffix', 'counter'),
}
# words that Sudachi doesn't cut, and how long the first half is
CUTS = {
    'はしっぽ': 1, 'どのような': 2, '十人': 1, '今手': 1, '田中前': 2, '綿畑': 1, '隠し扉': 2, '五千': 1,
    'テキサス州': 4, 'エリザベス女王': 5, 'ニューヨーク市': 6, '奈良県明日香村': 3,
}
# expressions that look right in the dictionary but are separate words in these sentences
NOT_EXPRESSIONS = set(
    'あっと あらん あると いるか おいて おきなさい しまった すれば そのこと それは それが これは たった たって ついて ついている つきまして '
    'ですか ですが でしょうか でない となり なして ないと ないん にして にやっ になると はなし はまる はいる はいつ まいる まだお もあれ もので '
    'もって やった やしない よりも をして がする がなる がいる がもっと さして さすが そると といい するがよい かせ かする をたく をたい '
    'に置いて に取って に連れて と言う と言った と言って からなる そうです そうだ しない とある どうだい まとめて まとまった がんばって なりかける なくして'.split()
)
# a run that starts with one of these is that particle and another word, whatever the dictionary has
# words that Sudachi cuts in the wrong place or that the scores take for another word: the stretch of a sentence with
# the word in brackets, its dictionary form, and a kanji or other form of the right entry
FIXED_WORDS = {
    '亭主を[しり]に': ('しり', '尻'),
    '[かぜ]の治療': ('かぜ', '風邪'),
    'の[そば]に': ('そば', '側'),
    '[そば]にいて': ('そば', '側'),
    'すぐ[そば]で': ('そば', '側'),
    '桜が[さく]': ('さく', '咲く'),
    '[かえで]は': ('かえで', '楓'),
    '[いちかばちか]': ('いちかばちか', '一か八か'),
    '勇敢で[かいかつな]': ('かいかつ', '快活'),
    'を[かけ]すきに': ('かける', '掛ける'),
    'かけ[すき]に': ('すき', '鋤'),
    '日曜には[やってません]': ('やる', '遣る'),
    '[しかと]は知り': ('しかと', '確と'),
    'すべての[あく]の': ('あく', '悪'),
    '種[なる]よ': ('なる', '成る'),
    '[旺然と]': ('旺然', '旺然'),
    '[平]部員': ('平', '平'),
    '平[部員]': ('部員', '部員'),
    '[手っ取り早く]': ('手っ取り早い', '手っ取り早い'),
    '[まいた]種': ('まく', '蒔く'),
    '[ありがね]': ('ありがね', '有り金'),
    '[なにげに]': ('なにげに', '何気に'),
    '卵が[かえる]': ('かえる', '孵る'),
    '仕事[がら]': ('がら', '柄'),
    '[がけくずれ]': ('がけくずれ', '崖崩れ'),
    '偽小切手を[つかまされた]': ('つかませる', '掴ませる'),
    '魔女[がり]': ('がり', '狩り'),
    '[いいかげん]な': ('いいかげん', 'いい加減'),
    '肩の荷が[おりました]': ('おりる', '下りる'),
    '警察署に[つけます]': ('つける', '着ける'),
    '彼女[は]しけで': ('は', 'は'),
    '彼女は[しけ]で': ('しけ', '時化'),
    'きつすぎて[はけない]': ('はく', '履く'),
    '[かんな]を': ('かんな', '鉋'),
    'ドアに[かんな]': ('かんな', '鉋'),
    '気を[つかっている]': ('つかう', '使う'),
    '父の[かたき]': ('かたき', '敵'),
    '彼が[よる]と': ('よる', '寄る'),
    '陽が[さし]': ('さす', '差す'),
    '[バン]の指紋': ('バン', 'van'),
    '温室で[ラン]': ('ラン', '蘭'),
    '[カキ]の新芽': ('カキ', '柿'),
    '[サイ]は人を': ('サイ', '犀'),
    '[タイ]航空': ('タイ', 'Thailand'),
    '[ビラ]を': ('ビラ', 'leaflet'),
    '[おじゃる]': ('おじゃる', 'おじゃる'),
    '[わははは]': ('わはは', 'わはは'),
    'い、[いっつも]': ('いつも', '何時も'),
    '船に[なれる]': ('なれる', '慣れる'),
    '弁護士に[なれる]': ('なれる', 'become'),
    '者には[なれない]': ('なれる', 'become'),
    '裕福に[なれない]': ('なれる', 'become'),
    '者には[なれぬ]': ('なれる', 'become'),
    '俺ら[いま]': ('いま', '今'),
    '[なし]はこの工場': ('なし', '梨'),
    '害に[なる]ほど': ('なる', '成る'),
    '害になる[ほど]': ('ほど', '程'),
    '[ホット]レモン': ('ホット', 'hot'),
}
# potential forms, and names and words JMdict lacks: (dictionary form, part of speech or a mark from FIXED_WORDS) → senses
EXTRA_ENTRIES = {
    ('なれる', 'become'): [['る verb', ['to be able to become'], 'potential form of なる']],
    ('がり', '狩り'): [['suffix', ['hunting', 'hunt for'], 'written 狩り']],
    ('つかませる', '掴ませる'): [['る verb', ['to make (someone) grab', 'to palm (a fake) off on'], 'causative form of つかむ']],
    ('なり', '助動詞'): [['helper verb', ['to be'], 'old form of だ and である']],
    ('バクスゲン', '名詞'): [['name', ['Vaxgen (company)'], '']],
    ('ダンヌ', '名詞'): [['name', ['Dan'], '']],
    ('トラング', '名詞'): [['name', ['Trang'], '']],
    ('レッズ', '名詞'): [['name', ['Reds (baseball team)'], '']],
    ('バルカン', '名詞'): [['name', ['the Balkans'], '']],
    ('テムズ', '名詞'): [['name', ['Thames (river in London)'], '']],
    ('チャルズ', '名詞'): [['name', ['Charles'], '']],
    ('聞き捨て', '名詞'): [['noun', ['letting (a remark) pass', 'ignoring what was said'], 'from 聞き捨てる']],
    ('ポール', '名詞'): [['name', ['Paul'], '']],
    ('サトヤマ', '名詞'): [['name', ['Satoyama'], '']],
    ('フェニックス', '名詞'): [['name', ['Phoenix (city in Arizona)'], '']],
    ('さっさと', '副詞'): [['adverb', ['quickly', 'promptly', 'without delay'], '']],
}
LEADING_PARTICLES = {'が', 'は', 'を', 'も'}


def to_hiragana(text):
    return re.sub('[ァ-ヶ]', lambda match: chr(ord(match[0]) - 0x60), text)


def rows(sql, *values):
    return database.execute(sql, values).fetchall()


def grouped(sql):
    found = collections.defaultdict(list)
    for key, value in database.execute(sql):
        found[key].append(value)
    return found


print('reading the dictionary')
kanji_forms = grouped('select idseq, text from Kanji order by ID')
kana_forms = grouped('select idseq, text from Kana order by ID')
by_kanji = grouped('select text, idseq from Kanji')
by_kana = collections.defaultdict(list)
for text, entry in database.execute('select text, idseq from Kana'):
    by_kana[to_hiragana(text)].append(entry)
common = {row[0] for row in rows('select idseq from Kana join KNP on kid = Kana.ID union select idseq from Kanji join KJP on kid = Kanji.ID')}
sense_ids = grouped('select idseq, ID from Sense order by ID')
kinds_of_sense = grouped('select sid, text from pos')
labels_of_sense = grouped('select sid, text from misc')
meanings_of_sense = grouped('select sid, text from SenseGloss')
remarks_of_sense = grouped('select sid, text from SenseInfo')
kana_limits = grouped('select sid, text from stagr')
kanji_limits = grouped('select sid, text from stagk')


def senses_of(entry):
    """(kinds, labels, sense id) of each sense; a sense without a kind has the kind of the one before."""
    kinds, senses = [], []
    for sense in sense_ids[entry]:
        kinds = kinds_of_sense.get(sense) or kinds
        senses.append((kinds, labels_of_sense.get(sense, []), sense))
    return senses


class Token:
    def __init__(self, morpheme, start):
        self.surface = morpheme.surface()
        self.start, self.end = start + morpheme.begin(), start + morpheme.end()
        self.base = morpheme.dictionary_form()
        self.normal = morpheme.normalized_form()
        self.sound = to_hiragana(morpheme.reading_form())
        self.kind = morpheme.part_of_speech()
        self.morpheme = morpheme
        self.key = None


class MarkedSentence:
    """Plain text, and how each stretch of it is read."""

    def __init__(self, marked):
        self.plain, self.sounds, self.inside = '', {}, set()
        for written, sound, other in re.findall(r'\{(.*?)\|(.*?)\}|([^{}*])', marked):
            start = len(self.plain)
            if written:
                self.sounds[start] = (start + len(written), sound)
                self.inside.update(range(start + 1, start + len(written)))
                self.plain += written
            else:
                self.sounds[start] = (start + 1, other)
                self.plain += other

    def sound(self, start, end):
        """The reading from start to end, or None when that cuts through one piece of furigana."""
        sound = ''
        while start < end:
            if start not in self.sounds:
                return None
            start, piece = self.sounds[start]
            sound += piece
        return to_hiragana(sound) if start == end else None


def base_sound(sentence, start, end, base):
    """How the dictionary form is read, going by the furigana of the form in the sentence."""
    surface = sentence.plain[start:end]
    if surface == base:
        return sentence.sound(start, end)
    shared = len(os.path.commonprefix([surface, base]))
    stem = sentence.sound(start, start + shared)
    if stem is None or HAS_KANJI.search(base[shared:]):
        return None
    return stem + to_hiragana(base[shared:])


def words_in(english):
    """The words of an English text that say something about what it means."""
    return {word for word in re.findall('[a-z]{3,}', english.lower())} - SMALL_WORDS


def score(entry, base, sound, kind, normal, english):
    senses = senses_of(entry)
    written = kanji_forms.get(entry, [])
    readings = [to_hiragana(form) for form in kana_forms[entry]]
    points = 0
    if sound:
        points += 20 if sound in readings else 0
        points += 2 if sound == readings[0] else 0
    wanted = AGREEING.get(kind[0], ())
    agreeing = [index for index, (kinds, _, _) in enumerate(senses) if any(want in name for want in wanted for name in kinds)]
    if agreeing:
        points += 8 if agreeing[0] == 0 else 6
    if kind[2] == '助数詞可能' and any('counter' in name for name in senses[0][0]):
        points += 1
    points += 3 if entry in common else 0
    points += 3 if english & words_in(' '.join(meaning for _, _, sense in senses[:3] for meaning in meanings_of_sense[sense])) else 0
    points += 1 if written and written[0] == base else 0
    if not HAS_KANJI.search(base):
        usually_kana = any(USUALLY_KANA in labels for _, labels, _ in senses)
        points += 5 if usually_kana or not written else 0
        points += 6 if normal in written else 0
    if all(OLD & set(labels) for _, labels, _ in senses):
        points -= 8
    return points


def leading_sense(entry, kind, after_te):
    """Which senses to list first: 'helper' for いる in 食べている, a part of speech, or '' for the usual order."""
    senses = senses_of(entry)
    if after_te and kind[0] in ('動詞', '形容詞') and any(is_helper_sense(sense) for sense in senses):
        return 'helper'
    wanted = AGREEING.get(kind[0], ())
    agreeing = [any(want in name for want in wanted for name in kinds) for kinds, _, _ in senses]
    return kind[0] if any(agreeing) and not agreeing[0] else ''


def is_helper_sense(sense):
    kinds, _, number = sense
    return any(name.startswith('auxiliary') for name in kinds) or any(
        re.search(r'-te form|"-te"|after.*-te|て form|follows a verb', remark) for remark in remarks_of_sense.get(number, [])
    )


def look_up(base, sound, kind, normal, english):
    """The best JMdict entry, or None."""
    if HAS_KANJI.search(base):
        candidates = by_kanji.get(base, [])
        if sound:
            matching = [entry for entry in candidates if sound in [to_hiragana(form) for form in kana_forms[entry]]]
            if candidates and not matching:
                other_reading[f'{base} {sound}'] += 1
            candidates = matching or candidates
    else:
        candidates = by_kana.get(to_hiragana(base), [])
    if not candidates:
        return None
    return max(candidates, key=lambda entry: (score(entry, base, sound, kind, normal, english), -entry))


def meanings_of(entry):
    return [meaning for sense in sense_ids[entry] for meaning in meanings_of_sense[sense]]


def is_translation(name, translation):
    """Whether the English sentence has this name, with a capital letter."""
    return bool(re.search(r'\b' + re.escape(re.sub(r' \(.*', '', name)) + r'\b', translation))


def look_up_name(base, sound, kind, english):
    """Names come from JMnedict: (word, reading, kind, meaning), or None."""
    if HAS_KANJI.search(base):
        found = rows('select idseq from NEKanji where text = ?', base)
    else:
        found = rows('select idseq from NEKana where text = ?', base)
    best = None
    for (entry,) in found:
        readings = [text for (text,) in rows('select text from NEKana where idseq = ?', entry)]
        written = rows('select text from NEKanji where idseq = ?', entry)
        if sound and sound not in [to_hiragana(text) for text in readings]:
            continue
        if not HAS_KANJI.search(base) and written:
            continue
        for (sense,) in rows('select ID from NETranslation where idseq = ?', entry):
            types = [text for (text,) in rows('select text from NETransType where tid = ?', sense)]
            meanings = [text for (text,) in rows('select text from NETransGloss where tid = ?', sense)]
            names = list(dict.fromkeys(NAME_KINDS.get(name, 'name') for name in types))
            wanted = {'地名': 'place', '人名': 'given name'}.get(kind[2])
            if kind[3] == '姓':
                wanted = 'surname'
            points = (2 if wanted in names else 0) + (1 if 'given name' in names or 'surname' in names else 0)
            # トム is Tom or Thom; the translation settles it
            in_translation = [meaning for meaning in meanings if words_in(re.sub(r'\(.*', '', meaning)) & english]
            meanings = in_translation or meanings
            points += 4 if in_translation else 0
            if meanings and (best is None or points > best[0]):
                best = (points, (base, readings[0], ', '.join(names), tuple(meanings[:1] if in_translation else meanings[:2])))
    return best and best[1]


def is_tail(token, previous):
    """Endings that belong to the verb or adjective before them: 食べ|まし|た, 呼ば|れ|て."""
    if token.kind[0] == '助動詞':
        if token.kind[4] == '助動詞-ダ':
            return previous.kind[0] == '形状詞' and token.surface in ('な', 'に')
        return previous.kind[0] in ('動詞', '形容詞', '助動詞') and token.kind[4] not in ('助動詞-デス', '助動詞-ラシイ')
    return (
        token.kind[1] == '接続助詞'
        and token.surface in ('て', 'で', 'ば', 'たり', 'だり', 'ちゃ', 'じゃ')
        and previous.kind[0] in ('動詞', '形容詞', '助動詞')
    )


entry_numbers: dict = {}
missing_fixed: set = set()
examples: dict = {}
seen_as = collections.defaultdict(collections.Counter)
expressions_used = collections.Counter()
unknown = collections.Counter()
other_reading = collections.Counter()
cut_furigana = collections.Counter()


def entry_number(key):
    return entry_numbers.setdefault(key, len(entry_numbers))


def find_expression(sentence, tokens, first):
    """The longest run of tokens that is one word in the dictionary: (tokens used, entry, base, sound)."""
    for count in range(min(LONGEST_EXPRESSION, len(tokens) - first), 1, -1):
        run = tokens[first : first + count]
        last = run[-1]
        if any(token.key for token in run) or not all(IS_WORD.search(token.surface) for token in run):
            continue
        if run[0].kind[0] == '助詞' and run[0].surface in LEADING_PARTICLES and sentence.plain[run[0].start : last.end] != 'をもって':
            continue
        # 助けて in 助けてくれる is the verb, not the cry for help
        after = tokens[first + count] if first + count < len(tokens) else None
        if last.kind[1] == '接続助詞' and last.surface in ('て', 'で') and after and after.kind[:2] == ('動詞', '非自立可能'):
            continue
        start, end = run[0].start, last.end
        for base in dict.fromkeys([sentence.plain[start:end], sentence.plain[start : last.start] + last.base]):
            has_kanji = bool(HAS_KANJI.search(base))
            sound = base_sound(sentence, start, end, base)
            if sound is None or base in NOT_EXPRESSIONS or (not has_kanji and len(base) < 3):
                continue
            entries = by_kanji.get(base, []) if has_kanji else by_kana.get(to_hiragana(base), [])
            for entry in sorted(entries, key=lambda entry: (entry not in common, entry)):
                if has_kanji:
                    if sound not in [to_hiragana(form) for form in kana_forms[entry]]:
                        continue
                else:
                    if to_hiragana(base) != base and not re.fullmatch('[ァ-ヺー]+', base):
                        continue
                    if kanji_forms.get(entry) and not any(USUALLY_KANA in labels for _, labels, _ in senses_of(entry)):
                        continue
                if all(OLD & set(labels) for _, labels, _ in senses_of(entry)):
                    continue
                return count, entry, base, sound
    return None


def split_furigana(marked):
    """Give each word its own furigana where one piece covers two: {数千人|…} becomes {数千|…}{人|…}."""
    sentence = MarkedSentence(marked)
    for token in [Token(morpheme, 0) for morpheme in tokenizer.tokenize(sentence.plain, SplitMode.C)]:
        if token.start in sentence.inside or token.end not in sentence.inside:
            continue
        written_end, sound = sentence.sounds.get(token.start, (0, ''))
        written = sentence.plain[token.start : written_end]
        if len(written) > len(token.surface) and sound.startswith(token.sound) and sound != token.sound:
            rest = written[len(token.surface) :]
            pieces = f'{{{token.surface}|{token.sound}}}{{{rest}|{sound[len(token.sound):]}}}'
            return split_furigana(marked.replace(f'{{{written}|{sound}}}', pieces))
    return marked


def fixed_words(sentence):
    """(start, end, key) of the words settled by hand in this sentence."""
    fixed = []
    for stretch, (base, form) in FIXED_WORDS.items():
        before, word, after = re.split(r'[\[\]]', stretch)
        for match in re.finditer(re.escape(before + word + after), sentence.plain):
            start = match.start() + len(before)
            if (base, form) in EXTRA_ENTRIES:
                fixed.append((start, start + len(word), ('extra', base, form)))
                continue
            entries = [
                entry
                for entry in (by_kanji[base] if HAS_KANJI.search(base) else by_kana[to_hiragana(base)])
                if form in kanji_forms.get(entry, []) + kana_forms[entry]
                or any(form in meaning for sense in sense_ids[entry] for meaning in meanings_of_sense[sense])
            ]
            if not entries:
                missing_fixed.add(stretch)
                continue
            entry = max(entries, key=lambda entry: (entry in common, -entry))
            fixed.append((start, start + len(word), ('word', entry, base, None, '')))
    return sorted(fixed)


def tokens_around(sentence, fixed):
    """Sudachi's tokens, with each word settled by hand as one token of its own."""
    tokens = [Token(morpheme, 0) for morpheme in tokenizer.tokenize(sentence.plain, SplitMode.C)]
    for start, end, key in fixed:
        kept = []
        for token in tokens:
            if token.end <= start or token.start >= end:
                kept.append(token)
                continue
            for left, right in ((token.start, start), (end, token.end)):
                if left < right:
                    kept += [Token(morpheme, left) for morpheme in tokenizer.tokenize(sentence.plain[left:right], SplitMode.C)]
            if token.start <= start < token.end:
                own = copy.copy(token)
                own.start, own.end, own.surface, own.key = start, end, sentence.plain[start:end], key
                kept.append(own)
        tokens = sorted(kept, key=lambda token: token.start)
    return tokens


def pieces_of(sentence, token):
    """Cut a token that isn't in the dictionary into two or more that may be, or return None."""
    if token.surface not in CUTS:
        pieces = [Token(piece, 0) for piece in token.morpheme.split(SplitMode.A)]
        if len(pieces) > 1:
            return pieces
    for cut in [CUTS[token.surface]] if token.surface in CUTS else range(len(token.surface) - 1, 0, -1):
        words = token.surface[:cut], token.surface[cut:]
        if token.start + cut in sentence.inside:
            continue
        if token.surface in CUTS or all(by_kanji.get(word) or (len(word) > 1 and by_kana.get(to_hiragana(word))) for word in words):
            pieces = [copy.copy(token), copy.copy(token)]
            for piece, word in zip(pieces, words):
                piece.surface = piece.base = piece.normal = word
            pieces[0].end = pieces[1].start = token.start + cut
            return pieces
    return None


def split(sentence, translation):
    """[start, end, key of the dictionary entry] for each word."""
    english = words_in(translation)
    tokens = tokens_around(sentence, fixed_words(sentence))
    found, index = [], 0
    while index < len(tokens):
        token = tokens[index]
        if not IS_WORD.search(token.surface):
            index += 1
            continue
        expression = None if token.key else find_expression(sentence, tokens, index)
        if token.key:
            count, key = 1, token.key
        elif expression:
            count, entry, base, sound = expression
            key = ('word', entry, base, sound, '')
            expressions_used[' '.join(part.surface for part in tokens[index : index + count]) + f' = {base}'] += 1
        else:
            count = 1
            after_te = index > 0 and tokens[index - 1].surface in ('て', 'で') and tokens[index - 1].kind[1] == '接続助詞'
            sound = base_sound(sentence, token.start, token.end, token.base)
            is_name = token.kind[1] == '固有名詞'
            entry = look_up(token.base, sound, token.kind, token.normal, english)
            key = ('word', entry, token.base, sound, leading_sense(entry, token.kind, after_te)) if entry else None
            if (token.base, token.kind[0]) in EXTRA_ENTRIES:
                key, is_name = ('extra', token.base, token.kind[0]), False
            if not key and (not is_name or token.surface in CUTS):
                pieces = pieces_of(sentence, token)
                if pieces:
                    tokens[index : index + 1] = pieces
                    continue
            katakana = re.fullmatch('[ァ-ヺー]+', token.surface)
            if is_name or not key or (katakana and key[0] != 'extra'):
                name = look_up_name(token.surface, sentence.sound(token.start, token.end), token.kind, english)
                translated = name and is_translation(name[-1][0], translation)
                if name and not key and not translated and HAS_KANJI.search(token.surface):
                    pieces = pieces_of(sentence, token)
                    if pieces:
                        tokens[index : index + 1] = pieces
                        continue
                if translated and katakana and key and english & words_in(' '.join(meanings_of(entry))):
                    translated = False
                if name and (not key or (translated and (katakana or entry not in common))):
                    key = ('name', *name)
            if not key and token.surface != token.base:
                entry = look_up(token.surface, sentence.sound(token.start, token.end), token.kind, token.normal, english)
                key = entry and ('word', entry, token.surface, sentence.sound(token.start, token.end), '')
            if not key and token.normal != token.base:
                entry = look_up(token.normal, None, token.kind, token.normal, english)
                key = entry and ('word', entry, token.normal, None, '')
        last = index + count - 1
        while last + 1 < len(tokens) and not tokens[last + 1].key and is_tail(tokens[last + 1], tokens[last]):
            last += 1
        start, end = token.start, tokens[last].end
        index = last + 1
        if not key:
            unknown[f'{token.surface} {token.kind[0]} in {sentence.plain}'] += 1
            continue
        if start in sentence.inside or end in sentence.inside:
            cut_furigana[sentence.plain[start:end] + ' in ' + sentence.plain] += 1
            continue
        seen_as[key][sentence.plain[start:end]] += 1
        examples.setdefault(key, sentence.plain)
        found.append((start, end, key))
    return found


def key_of_word(word, reading):
    """The key of the entry with this spelling and reading, for a word that meanings.json takes for another one."""
    candidates = by_kanji[word] if HAS_KANJI.search(word) else by_kana[to_hiragana(word)]
    entries = [entry for entry in candidates if reading in kana_forms[entry]]
    if not entries:
        raise SystemExit(f'meanings.json has {word} {reading}, which is not in the dictionary')
    entry = max(entries, key=lambda entry: (word in kanji_forms.get(entry, kana_forms[entry]), entry in common, -entry))
    return ('word', entry, word, reading, '')


def short_kinds(kinds):
    shown = []
    for name in kinds:
        for beginning, label in KINDS:
            if name.startswith(beginning):
                shown.append(label)
                break
    if 'noun' in shown and 'noun, takes する' in shown:
        shown.remove('noun')
    if 'noun' in shown and 'noun, takes の' in shown:
        shown.remove('noun')
    return ', '.join(dict.fromkeys(shown))


def written_entry(key):
    if key[0] == 'extra':
        return [key[1], '', '', EXTRA_ENTRIES[key[1:]]]
    if key[0] == 'name':
        _, word, sound, kind, meanings = key
        return [word, sound if HAS_KANJI.search(word) else '', '', [[f'name, {kind}' if kind != 'name' else 'name', list(meanings), '']]]
    _, entry, base, sound, leading = key
    readings = kana_forms[entry]
    if not HAS_KANJI.search(base):
        reading = ''
    else:
        reading = next((form for form in readings if to_hiragana(form) == sound), readings[0])
    senses = senses_of(entry)
    fitting = [
        sense
        for sense in senses
        if (not kana_limits.get(sense[2]) or (reading or base) in kana_limits[sense[2]])
        and (not kanji_limits.get(sense[2]) or not reading or base in kanji_limits[sense[2]])
        and not OLD & set(sense[1])
    ]
    fitting = fitting or senses
    if leading == 'helper':
        fitting = sorted(fitting, key=lambda sense: not is_helper_sense(sense))
    elif leading:
        wanted = AGREEING[leading]
        fitting = sorted(fitting, key=lambda sense: not any(want in name for want in wanted for name in sense[0]))
    shown = []
    for kinds, labels, sense in fitting[:MOST_SENSES]:
        notes = [NOTES[label] for label in labels if label in NOTES]
        notes += [remark for remark in remarks_of_sense.get(sense, []) if len(remark) <= 70]
        shown.append([short_kinds(kinds), meanings_of_sense[sense][:MOST_MEANINGS], '; '.join(notes)])
    # a word the sentence has in kana, but that is often written with kanji
    usually_kana = any(USUALLY_KANA in labels for _, labels, _ in senses)
    forms = kanji_forms.get(entry, [])
    with_kanji = forms[0] if forms and not reading and not usually_kana else ''
    return [base, reading, with_kanji, shown]


sentences = [sentence for info in kanji_infos for word in info['words'] for sentence in word.get('sentences', [])]
print('splitting', len(sentences), 'sentences')
covered = total = 0
entry_meanings = collections.defaultdict(list)
used_choices: set = set()
for sentence in sentences:
    sentence['text'] = split_furigana(sentence['text'])
    marked = MarkedSentence(sentence['text'])
    parts = []
    choices = meanings_here.get(sentence['clip'], {})
    for start, end, key in split(marked, sentence['english']):
        place = f'{start} {marked.plain[start:end]}'
        meaning = choices.get(place)
        if meaning:
            used_choices.add((sentence['clip'], place))
        if isinstance(meaning, list):
            word, reading, meaning = meaning
            key = key_of_word(word, reading)
        number = entry_number(key)
        meanings = entry_meanings[number]
        if meaning and meaning not in meanings:
            meanings.append(meaning)
        parts += [start, end - start, number, meanings.index(meaning) if meaning else -1]
        covered += end - start
    total += sum(bool(IS_WORD.search(character)) for character in marked.plain)
    sentence['parts'] = parts

if missing_fixed:
    raise SystemExit(f'no entry for {missing_fixed}')
unused = [f'{clip} {place}' for clip, choices in meanings_here.items() for place in choices if (clip, place) not in used_choices]
if unused:
    raise SystemExit(f'meanings.json has {len(unused)} words that the sentences do not have, such as {unused[:5]}')
entries = [[*written_entry(key), entry_meanings[number]] for key, number in entry_numbers.items()]
for path, items in ((kanji_path, kanji_infos), (os.path.join(data_folder, 'dictionary.json'), entries)):
    lines = [json.dumps(item, ensure_ascii=False, separators=(',', ':')) for item in items]
    with open(path, 'w', encoding='utf8') as output:
        output.write('[\n' + ',\n'.join(lines) + '\n]\n')
print(f'{len(entries)} entries, {covered / total:.2%} of the letters are in a word with an entry')

if report_path:
    with open(report_path, 'w', encoding='utf8') as report:
        for title, counts in (('not found', unknown), ('cuts furigana', cut_furigana), ('other reading', other_reading), ('expressions', expressions_used)):
            print(f'\n== {title}: {len(counts)}, {sum(counts.values())} times', file=report)
            for text, count in counts.most_common():
                print(count, text, file=report)
        print('\n== entries', file=report)
        for key, entry in sorted(zip(entry_numbers, entries), key=lambda pair: -sum(seen_as[pair[0]].values())):
            forms = ' '.join(form for form, _ in seen_as[key].most_common(5))
            print(sum(seen_as[key].values()), key[1], json.dumps(entry, ensure_ascii=False)[:200], '|', forms, '|', examples.get(key, ''), file=report)
