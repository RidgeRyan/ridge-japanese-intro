/** x, y and sometimes pen pressure, in 0..1 pad coordinates (reference strokes use KanjiVG's 0..109 box) */
export type Point = number[];
export type Stroke = Point[];

export interface Sentence {
  /** Japanese with {kanji|reading} furigana and *…* around the practised word */
  text: string;
  english: string;
  clip: string;
  /** start, length, dictionary entry and meaning here of each word in the plain text, one after the other */
  parts?: number[];
}

export interface Word {
  word: string;
  reading: string;
  meaning: string;
  /** which of the kanji's readings this word shows */
  uses?: string;
  clip: string;
  sentences?: Sentence[];
}

export interface KanjiInfo {
  kanji: string;
  meaning: string;
  also: string[];
  /** 1-6 primary school, 7-9 junior high, 10 high school */
  grade: number;
  /** rank among the most used kanji, 1 is the most common */
  frequency: number;
  strokeCount: number;
  on: string[];
  kun: string[];
  trick: string;
  words: Word[];
}

export type QuestionKind = 'draw' | 'meaning' | 'reading';

export interface DrawingCheck {
  passed: boolean;
  looksLike: string | null;
  notes: string[];
}

export interface Question {
  kind: QuestionKind;
  kanji: string;
  /** index into the kanji's words, for draw and reading questions */
  wordIndex: number;
  /** the six meanings to pick from */
  choices?: string[];
  answer: Stroke[] | string | null;
  /** answers were shown for this question */
  revealed?: boolean;
  check?: DrawingCheck;
  /** the person's own verdict from the results page */
  overruled?: boolean;
  /** the first answer when the question was tried again; it is the one that counts */
  firstAnswerRight?: boolean;
}

export interface Quiz {
  id: number;
  /** day number the quiz was started on */
  day: number;
  index: number;
  /** set for a quiz on one school grade, which is practice and doesn't change any streaks */
  grade?: number;
  questions: Question[];
}

export interface Session {
  id: number;
  right: number;
  total: number;
  missed: string[];
  /** the school grade, for grade quizzes */
  grade?: number;
}
