/**
 * Plays the recorded VOICEVOX clips, or the device's own Japanese voice where there is no clip.
 * Clips are packed 60 kanji to a file and a pack is downloaded the first time it's needed.
 */
import { kanjiPosition } from './data';
import { query, queryAll } from './dom';
import { changeSettings, KEYS, settings, store } from './store';

const KANJI_PER_PACK = 60;
const CLIPS_OPTION = 'voicevox';
const HAS_SPEECH_SYNTHESIS = 'speechSynthesis' in window;

export interface Spoken {
  clip: string;
  /** what the device voice should say if there is no clip */
  text: string;
}

/** the index and the packs have to match, so never use an outdated copy from the browser's cache */
const FRESH: RequestInit = { cache: 'no-cache' };

/** clip name → [bytes from the clip's start to the end of the pack, length in bytes] */
type PackIndex = Record<string, [number, number]>;
interface Pack {
  index: PackIndex;
  sound: ArrayBuffer;
}

/** false once it turns out that this copy of the site comes without the recorded clips */
let hasClips = true;
const packs = new Map<number, Promise<Pack | null>>();
const clipUrls = new Map<string, string>();
const player = new Audio();
let deviceVoices: SpeechSynthesisVoice[] = [];
let deviceVoice: SpeechSynthesisVoice | null = null;
let useClips = store.get(KEYS.voice, CLIPS_OPTION) === CLIPS_OPTION;
let volume = Math.min(1, Math.max(0, store.get(KEYS.volume, 50) / 100));
/** goes up with every request, so a slow download can't talk over a newer one */
let latestRequest = 0;

/** one entry per pack, shared by all of them */
let packIndexes: Promise<PackIndex[]> | null = null;

async function downloadIndexes(): Promise<PackIndex[]> {
  const response = await fetch('audio/index.json', FRESH);
  if (!response.ok) throw new Error('No audio index');
  return (await response.json()) as PackIndex[];
}

/** The clips are optional: without them, leave VOICEVOX out of the voice menu and the credits. */
async function checkForClips(): Promise<void> {
  // a page opened straight from a folder can't read the clips
  if (location.protocol !== 'file:') {
    const response = await fetch('audio/index.json', { method: 'HEAD' }).catch(() => null);
    if (response?.status !== 404) return;
  }
  hasClips = false;
  loadVoices();
  for (const element of queryAll('.clipsOnly')) element.hidden = true;
}

async function downloadPack(packNumber: number): Promise<Pack | null> {
  try {
    packIndexes ??= downloadIndexes();
    const [indexes, response] = await Promise.all([
      packIndexes,
      fetch(`audio/pack${String(packNumber).padStart(2, '0')}.mp3`, FRESH),
    ]);
    if (!response.ok) return null;
    return { index: indexes[packNumber], sound: await response.arrayBuffer() };
  } catch {
    // offline: try again next time
    packIndexes = null;
    packs.delete(packNumber);
    return null;
  }
}

function packFor(kanji: string): Promise<Pack | null> {
  const packNumber = Math.floor(kanjiPosition(kanji) / KANJI_PER_PACK);
  if (!packs.has(packNumber)) packs.set(packNumber, downloadPack(packNumber));
  return packs.get(packNumber)!;
}

/** Start downloading the clips for these kanji so the first tap isn't slow. */
export function prepareAudio(kanjiList: string[]): void {
  if (useClips) for (const kanji of kanjiList) void packFor(kanji);
}

async function clipUrl(kanji: string, clip: string): Promise<string | null> {
  const ready = clipUrls.get(clip);
  if (ready) return ready;
  const pack = await packFor(kanji);
  const place = pack?.index[clip];
  if (!pack || !place) return null;
  const [fromEnd, length] = place;
  const offset = pack.sound.byteLength - fromEnd;
  const url = URL.createObjectURL(new Blob([pack.sound.slice(offset, offset + length)], { type: 'audio/mpeg' }));
  clipUrls.set(clip, url);
  return url;
}

function speakWithDevice(text: string): void {
  if (!HAS_SPEECH_SYNTHESIS) return;
  try {
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ja-JP';
    if (deviceVoice) utterance.voice = deviceVoice;
    utterance.rate = 0.8;
    utterance.volume = volume;
    speechSynthesis.speak(utterance);
  } catch {
    /* speech unavailable */
  }
}

export function stopSpeaking(): void {
  latestRequest++;
  player.pause();
  if (HAS_SPEECH_SYNTHESIS) speechSynthesis.cancel();
}

/** Say a word or sentence that belongs to a kanji. */
export async function speak(kanji: string, spoken: Spoken): Promise<void> {
  stopSpeaking();
  const request = latestRequest;
  const url = useClips ? await clipUrl(kanji, spoken.clip) : null;
  if (request !== latestRequest) return;
  if (!url) {
    speakWithDevice(spoken.text);
    return;
  }
  player.src = url;
  player.volume = volume;
  // browsers may refuse to play before the first tap on the page
  player.play().catch(() => {});
}

/** Prefer the natural-sounding voices that some systems ship. */
function voiceRank(voice: SpeechSynthesisVoice): number {
  if (/natural|neural|online/i.test(voice.name)) return 4;
  if (/google/i.test(voice.name)) return 3;
  if (/premium|enhanced|kyoko|otoya|o-ren|hattori/i.test(voice.name)) return 2;
  return 1;
}

function loadVoices(): void {
  if (HAS_SPEECH_SYNTHESIS) {
    deviceVoices = speechSynthesis
      .getVoices()
      .filter((voice) => /^ja/i.test(voice.lang))
      .sort((first, second) => voiceRank(second) - voiceRank(first));
  }
  const wanted = store.get(KEYS.voice, CLIPS_OPTION);
  deviceVoice = deviceVoices.find((voice) => voice.name === wanted) ?? deviceVoices[0] ?? null;
  if (!deviceVoice) useClips = true;
  if (!hasClips) useClips = false;

  const menu = query<HTMLSelectElement>('#voiceMenu');
  const deviceOptions = deviceVoices.map((voice, index) => new Option(`Device: ${voice.name}`, String(index)));
  if (hasClips) deviceOptions.unshift(new Option('VOICEVOX:春日部つむぎ (natural)', CLIPS_OPTION));
  if (!deviceOptions.length) deviceOptions.push(new Option('No Japanese voice on this device', ''));
  menu.replaceChildren(...deviceOptions);
  if (useClips) menu.value = CLIPS_OPTION;
  else if (deviceVoice) menu.value = String(deviceVoices.indexOf(deviceVoice));
}

function setVolume(percent: number): void {
  volume = percent / 100;
  player.volume = volume;
  store.set(KEYS.volume, percent);
  for (const slider of queryAll<HTMLInputElement>('.volume input')) slider.value = String(percent);
}

/** A button that turns auto-play on and off for quizzes or for lessons. */
function connectAutoPlay(selector: string, setting: 'quizAutoPlay' | 'studyAutoPlay'): void {
  const button = query(selector);
  const render = () => {
    button.textContent = settings[setting] ? 'Auto-play: on' : 'Auto-play: off';
    button.setAttribute('aria-pressed', String(settings[setting]));
  };
  button.addEventListener('click', () => {
    changeSettings({ [setting]: !settings[setting] });
    render();
  });
  render();
}

export function initSpeech(): void {
  loadVoices();
  void checkForClips();
  if (HAS_SPEECH_SYNTHESIS) speechSynthesis.addEventListener('voiceschanged', loadVoices);
  // 本 is the sample for the voice test and the volume sliders
  const sample = () => void speak('本', { clip: query('#voiceTest').dataset.clip ?? '', text: 'ほん' });
  query<HTMLSelectElement>('#voiceMenu').addEventListener('change', (event) => {
    const choice = (event.target as HTMLSelectElement).value;
    const voice = deviceVoices[Number(choice)];
    useClips = choice === CLIPS_OPTION || !voice;
    if (!useClips) deviceVoice = voice;
    store.set(KEYS.voice, useClips ? CLIPS_OPTION : voice.name);
    sample();
  });
  query('#voiceTest').addEventListener('click', sample);
  setVolume(Math.round(volume * 100));
  for (const slider of queryAll<HTMLInputElement>('.volume input')) {
    slider.addEventListener('input', () => setVolume(Number(slider.value)));
  }
  connectAutoPlay('#quizAuto', 'quizAutoPlay');
  connectAutoPlay('#studyAuto', 'studyAutoPlay');
}
